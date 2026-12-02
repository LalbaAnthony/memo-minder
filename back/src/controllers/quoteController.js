const frmtr = require('../helpers/frmtr');
const logConsole = require('../helpers/logConsole');

// Free tier: 5 requests per 30 s per IP, shared by every user since the call comes from this server.
// The batch is kept in memory so traffic never reaches ZenQuotes more than once per BATCH_LIFETIME_MS.
const ZENQUOTES_URL = 'https://zenquotes.io/api/quotes';
const BATCH_LIFETIME_MS = 1000 * 60 * 60; // 1 hour
const RETRY_DELAY_MS = 1000 * 60; // after a failed call, wait before calling ZenQuotes again
const FETCH_TIMEOUT_MS = 5000;

// When the IP is rate limited, ZenQuotes still answers 200 with a placeholder quote signed by this author.
const ZENQUOTES_PLACEHOLDER_AUTHOR = 'zenquotes.io';

let batch = [];
let batchFetchedAt = 0;
let nextFetchAllowedAt = 0;
let pendingFetch = null;

const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';

async function fetchBatch() {
    const response = await fetch(ZENQUOTES_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok)
        throw new Error(`ZenQuotes answered HTTP ${response.status}`);

    const body = await response.json();
    if (!Array.isArray(body))
        throw new Error('ZenQuotes answered an unexpected payload');

    const quotes = body
        .filter((item) => isNonEmptyString(item?.q) && isNonEmptyString(item?.a) && item.a.trim() !== ZENQUOTES_PLACEHOLDER_AUTHOR)
        .map((item) => ({ quote: item.q.trim(), author: item.a.trim() }));

    if (quotes.length === 0)
        throw new Error('ZenQuotes answered no usable quote (rate limited?)');

    return quotes;
}

// Never rejects: an upstream failure is logged, delays the next attempt by RETRY_DELAY_MS
// and leaves the previous batch (possibly empty) in place for the caller to serve.
async function refreshBatchIfStale() {
    const now = Date.now();
    if (batch.length > 0 && now - batchFetchedAt < BATCH_LIFETIME_MS) return;
    if (now < nextFetchAllowedAt) return;

    // Concurrent requests share a single upstream call
    if (!pendingFetch) {
        pendingFetch = fetchBatch()
            .then((quotes) => {
                batch = quotes;
                batchFetchedAt = Date.now();
            })
            .catch((error) => {
                nextFetchAllowedAt = Date.now() + RETRY_DELAY_MS;
                logConsole(`Quote fetch failed: ${error.message}`, 'error');
            })
            .finally(() => {
                pendingFetch = null;
            });
    }

    await pendingFetch;
}

exports.getQuote = async (req, res) => {
    await refreshBatchIfStale();

    if (batch.length === 0)
        return res.status(502).json(frmtr('error', null, 'Quote service unavailable'));

    const quote = batch[Math.floor(Math.random() * batch.length)];
    return res.status(200).json(frmtr('success', quote));
};
