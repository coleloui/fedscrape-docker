export type {
  RateResponse,
  RateSeriesResponse,
  RateSeriesEntry,
  RateTypesResponse,
  RateAverageResponse,
  SpreadResponse,
  Message,
  ChatRequest,
  ChatResponse,
} from '@/api/generated'

// Manual types until API client is regenerated
export interface NotableEvent {
  type:
    'large_move' | 'period_extreme' | 'round_cross' | 'spread_event' | 'streak'
  severity: 'high' | 'medium' | 'low'
  rate_type: string | null
  headline: string
  detail: string
}

export interface NotableMovesResponse {
  date: string
  events: NotableEvent[]
}
