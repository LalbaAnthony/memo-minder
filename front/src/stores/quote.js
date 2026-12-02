import { defineStore } from 'pinia'
import axios from 'axios'
import { VITE_BACK_API_URL } from '@/config'

const quotesApi = axios.create({
  baseURL: VITE_BACK_API_URL,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
})

export const useQuoteStore = defineStore('quote', {
  persist: true,
  state: () => ({
    quote: {
      loading: false,
      data: {}
    },
    lastFetch: null,
    lifeTime: 1000 * 60 * 60 * 24 // 24 hours
  }),

  actions: {
    async fetchQuote() {
      // Loading
      this.quote.loading = true

      // Data
      this.quote.data = {}

      try {
        const resp = await quotesApi.get('/quote')
        this.quote.data = resp.data?.data || {}

        // The component adds its own quotation marks: strip double quotes, keep apostrophes
        if (this.quote.data.quote) {
          this.quote.data.quote = this.quote.data.quote.replace(/["“”]/g, '')
        }

        // Last fetch
        this.lastFetch = new Date()
      } catch (error) {
        // lastFetch is left untouched, so the next fetchQuoteIfTooOld() retries
        console.error('Quote fetch failed:', error.message)
      } finally {
        // Loading
        this.quote.loading = false
      }
    },

    async fetchQuoteIfTooOld() {
      const nowDate = new Date()
      const lastFetch = this.lastFetch ? new Date(this.lastFetch) : null

      if (!this.lastFetch || nowDate - lastFetch > this.lifeTime || !this.quote?.data?.quote) {
        await this.fetchQuote()
      }
    }
  }
})
