jest.mock('../../helpers/logConsole', () => jest.fn());

const HOUR = 1000 * 60 * 60;
const MINUTE = 1000 * 60;

const upstreamBatch = [
    { q: 'First quote.', a: 'First Author', c: 12, h: '<blockquote>...</blockquote>' },
    { q: 'Second quote.', a: 'Second Author', c: 13, h: '<blockquote>...</blockquote>' },
];
const rateLimitedBatch = [
    { q: 'Too many requests. Obtain an auth key for unlimited access.', a: 'zenquotes.io', h: '' },
];

const okResponse = (body) => ({ ok: true, status: 200, json: async () => body });
const errorResponse = (status) => ({ ok: false, status, json: async () => ({}) });

const mockRes = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json = jest.fn().mockReturnValue(res);
    return res;
};

let quoteController;
let logConsole;
let now;

beforeEach(() => {
    // The batch cache lives in module scope: start every test from a fresh module
    jest.resetModules();
    quoteController = require('../../controllers/quoteController');
    logConsole = require('../../helpers/logConsole');

    now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    global.fetch = jest.fn();
});

afterEach(() => {
    jest.restoreAllMocks();
    delete global.fetch;
});

describe('quoteController.getQuote', () => {
    test('answers one quote from the ZenQuotes batch, mapped to { quote, author }', async () => {
        global.fetch.mockResolvedValue(okResponse(upstreamBatch));
        const res = mockRes();

        await quoteController.getQuote({}, res);

        expect(global.fetch).toHaveBeenCalledWith('https://zenquotes.io/api/quotes', expect.any(Object));
        expect(res.status).toHaveBeenCalledWith(200);
        const body = res.json.mock.calls[0][0];
        expect(body.status).toBe('success');
        expect([
            { quote: 'First quote.', author: 'First Author' },
            { quote: 'Second quote.', author: 'Second Author' },
        ]).toContainEqual(body.data);
    });

    test('serves the cached batch until it is one hour old, then refetches', async () => {
        global.fetch.mockResolvedValue(okResponse(upstreamBatch));

        await quoteController.getQuote({}, mockRes());
        now += HOUR - 1;
        await quoteController.getQuote({}, mockRes());
        expect(global.fetch).toHaveBeenCalledTimes(1);

        now += 1;
        await quoteController.getQuote({}, mockRes());
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test('concurrent requests share a single upstream call', async () => {
        global.fetch.mockResolvedValue(okResponse(upstreamBatch));
        const responses = [mockRes(), mockRes(), mockRes()];

        await Promise.all(responses.map((res) => quoteController.getQuote({}, res)));

        expect(global.fetch).toHaveBeenCalledTimes(1);
        responses.forEach((res) => expect(res.status).toHaveBeenCalledWith(200));
    });

    test('answers 502 when ZenQuotes fails and nothing is cached', async () => {
        global.fetch.mockResolvedValue(errorResponse(503));
        const res = mockRes();

        await quoteController.getQuote({}, res);

        expect(res.status).toHaveBeenCalledWith(502);
        expect(res.json.mock.calls[0][0].status).toBe('error');
        expect(logConsole).toHaveBeenCalledWith(expect.stringContaining('HTTP 503'), 'error');
    });

    test('answers 502 when the network call rejects', async () => {
        global.fetch.mockRejectedValue(new Error('getaddrinfo ENOTFOUND zenquotes.io'));
        const res = mockRes();

        await quoteController.getQuote({}, res);

        expect(res.status).toHaveBeenCalledWith(502);
        expect(logConsole).toHaveBeenCalledWith(expect.stringContaining('ENOTFOUND'), 'error');
    });

    test('treats the rate-limit placeholder as a failure', async () => {
        global.fetch.mockResolvedValue(okResponse(rateLimitedBatch));
        const res = mockRes();

        await quoteController.getQuote({}, res);

        expect(res.status).toHaveBeenCalledWith(502);
    });

    test('drops malformed items and keeps the usable ones', async () => {
        global.fetch.mockResolvedValue(okResponse([
            { q: '', a: 'Nobody' },
            { q: 'Only quote.', a: 'Only Author' },
            { q: 'No author.' },
            null,
        ]));
        const res = mockRes();

        await quoteController.getQuote({}, res);

        expect(res.json.mock.calls[0][0].data).toEqual({ quote: 'Only quote.', author: 'Only Author' });
    });

    test('waits one minute after a failure before calling ZenQuotes again', async () => {
        global.fetch.mockResolvedValue(errorResponse(500));

        await quoteController.getQuote({}, mockRes());
        now += MINUTE - 1;
        await quoteController.getQuote({}, mockRes());
        expect(global.fetch).toHaveBeenCalledTimes(1);

        now += 1;
        global.fetch.mockResolvedValue(okResponse(upstreamBatch));
        const res = mockRes();
        await quoteController.getQuote({}, res);
        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(res.status).toHaveBeenCalledWith(200);
    });

    test('keeps serving the stale batch when the refresh fails', async () => {
        global.fetch.mockResolvedValueOnce(okResponse(upstreamBatch));
        await quoteController.getQuote({}, mockRes());

        now += HOUR;
        global.fetch.mockResolvedValueOnce(errorResponse(500));
        const res = mockRes();
        await quoteController.getQuote({}, res);

        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json.mock.calls[0][0].status).toBe('success');
    });
});
