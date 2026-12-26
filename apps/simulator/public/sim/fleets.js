// Reads the fleets from data/fleets.json. To add, remove or resize a fleet, edit that file (see README).
import fleetData from './data/fleets.json' with { type: 'json' };

export const FLEETS = fleetData;
