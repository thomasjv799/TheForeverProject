/**
 * Guest logistics through the API (#12): hotels, the pickup list with cars and
 * drivers, and the check-in desk. Rooms and pickup details travel on the guest
 * (guestsApi); seating has no screen in this variant yet.
 */
import { must, type Schemas } from '@api/client';
import type { Hotel, Transport } from '@mock';
import { api } from './apiBase';

export type CheckinStatus = Schemas['CheckinStatus'];

const hotelFromApi = (h: Schemas['Hotel']): Hotel => ({
  id: h.id, name: h.name ?? '', totalRooms: h.totalRooms ?? 0, rooms: h.rooms ?? [], distance: h.distance ?? '', occupied: h.occupied,
});

export const loadHotels = async () => (await must(api.GET('/hotels'))).map(hotelFromApi);

export async function addHotel(h: { name: string; rooms: string[]; distance: string }): Promise<Hotel> {
  return hotelFromApi(await must(api.POST('/hotels', { body: { name: h.name, rooms: h.rooms, totalRooms: h.rooms.length, ...(h.distance ? { distance: h.distance } : {}) } })));
}

const transportFromApi = (p: Schemas['PickupAssignment']): Transport => ({
  guestId: p.guestId ?? '', car: p.car ?? '', driver: p.driver ?? '', status: p.status ?? 'unassigned',
});

export const loadTransport = async () => (await must(api.GET('/pickups'))).map(transportFromApi);

export async function updatePickup(t: Transport): Promise<Transport> {
  const body = { car: t.car, driver: t.driver, status: t.status };
  return transportFromApi(await must(api.PATCH('/pickups/{guestId}', { params: { path: { guestId: t.guestId } }, body })));
}

export const loadCheckin = (functionId: string) => must(api.GET('/checkin/{functionId}', { params: { path: { functionId } } }));

export const setArrived = (functionId: string, householdId: string, arrived: boolean) =>
  must(api.PUT('/checkin/{functionId}/households/{householdId}', { params: { path: { functionId, householdId } }, body: { arrived } }));
