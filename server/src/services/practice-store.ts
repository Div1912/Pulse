import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import { newBook, type PracticeBook } from '../rules/practice'

/** Practice books by wallet. Kept apart from real trades so they never reach the trade log or loss limit. */
const FILE = dataFile('practice.json', process.env.PRACTICE_FILE)

let books: Record<string, PracticeBook> | null = null

function load(): Record<string, PracticeBook> {
  if (books) return books
  try {
    books = readJson<Record<string, PracticeBook>>(FILE)
  } catch {
    books = {}
  }
  return books
}

export const bookOf = (wallet: string): PracticeBook => load()[wallet] ?? newBook(Date.now())

export function saveBook(wallet: string, book: PracticeBook) {
  load()[wallet] = book
  writeJson(FILE, books)
}

export function resetBook(wallet: string): PracticeBook {
  const book = newBook(Date.now())
  saveBook(wallet, book)
  return book
}
