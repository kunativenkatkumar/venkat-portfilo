import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

// Node 26 experimental localStorage without --localstorage-file can return undefined in JSDOM
const storageMap = new Map<string, string>()
const mockStorage: Storage = {
  get length() {
    return storageMap.size
  },
  clear: () => storageMap.clear(),
  getItem: (key: string) => storageMap.get(key) ?? null,
  key: (index: number) => Array.from(storageMap.keys())[index] ?? null,
  removeItem: (key: string) => {
    storageMap.delete(key)
  },
  setItem: (key: string, value: string) => {
    storageMap.set(key, String(value))
  },
}

Object.defineProperty(globalThis, 'localStorage', {
  value: mockStorage,
  writable: true,
  configurable: true,
})
Object.defineProperty(window, 'localStorage', {
  value: mockStorage,
  writable: true,
  configurable: true,
})

// Provide clean IntersectionObserver mock for Framer Motion in JSDOM
class MockIntersectionObserver {
  observe = vi.fn()
  unobserve = vi.fn()
  disconnect = vi.fn()
}

Object.defineProperty(window, 'IntersectionObserver', {
  writable: true,
  configurable: true,
  value: MockIntersectionObserver,
})
