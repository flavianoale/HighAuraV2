import Dexie, { Table } from 'dexie'

export type EventType =
  | 'app_opened' | 'block_started' | 'timer_completed' | 'task_toggled'
  | 'block_completed' | 'block_failed' | 'critical_violation'
  | 'mood_logged' | 'sleep_logged' | 'weight_logged'
  | 'strict_mode_changed' | 'contract_signed'
  | 'meal_logged' | 'workout_logged' | 'study_logged' | 'prayer_logged'

export interface AppEvent { id?: number; ts: number; type: EventType; data?: any }

export interface Settings {
  id: 'singleton'
  honor: number
  strictMode: boolean
  strictPinHash: string
  criticalPenalty: number
  audioEnabled: boolean
  audioArmed: boolean
  contractSignedAt?: number
  contractRenewEveryDays: number
}

export interface AudioAsset { id: 'main'; mime: string; blob: Blob; updatedAt: number }

export class HighAuraDB extends Dexie {
  events!: Table<AppEvent, number>
  settings!: Table<Settings, string>
  audio!: Table<AudioAsset, string>
  constructor() {
    super('highAura')
    this.version(1).stores({ events: '++id, ts, type', settings: 'id', audio: 'id' })
  }
}

export const db = new HighAuraDB()

export const DEFAULT_SETTINGS: Settings = {
  id:'singleton',
  honor: 100,
  strictMode: false,
  strictPinHash: '',
  criticalPenalty: 30,
  audioEnabled: true,
  audioArmed: false,
  contractRenewEveryDays: 90
}
