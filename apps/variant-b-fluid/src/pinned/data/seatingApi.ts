/**
 * Reception seating through the API (#11): tables, and the households seated
 * at them. Seating works on households, never single guests, and the server
 * holds each table's capacity (a seat past it answers 409).
 */
import { must, type Schemas } from '@api/client';
import { api } from './apiBase';

export type SeatingTable = Schemas['SeatingTable'];
export type Household = Schemas['Household'];

export const loadTables = () => must(api.GET('/tables'));
export const loadHouseholds = () => must(api.GET('/households'));

/** Seat a household at a table, or unseat it (null). */
export const seat = (householdId: string, tableId: string | null) =>
  must(api.PUT('/households/{householdId}/seat', { params: { path: { householdId } }, body: { tableId } }));
