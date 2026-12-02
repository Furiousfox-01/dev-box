import { format, supportedDialects } from 'sql-formatter'

export const DIALECTS: string[] = [...supportedDialects]

export type KeywordCase = 'upper' | 'lower' | 'preserve'

export function formatSql(sql: string, language: string, keywordCase: KeywordCase, tabWidth: number, useTabs: boolean): string {
  return format(sql, { language: language as never, keywordCase, tabWidth, useTabs })
}
