/** Where jobs happen in the city. Coordinates are world x/z on the south walk, the plaza and the boulevard. */

export interface JobLegSpec {
  label: string;
  x: number;
  z: number;
  hold: number; // seconds to hold F at the spot (0 = just arrive)
  r?: number; // how close counts as arriving (default 7 m)
}

export interface WorksiteSpec {
  name: string;
  x: number;
  z: number;
  stations: { x: number; z: number; label: string }[];
}

export const WORKSITES: Record<string, WorksiteSpec> = {
  Retail: {
    name: 'Metro Mart 24/7',
    x: 5, z: 25,
    stations: [
      { x: 1, z: 24.5, label: 'Stock the shelves' },
      { x: 9, z: 24.5, label: 'Serve a customer at the till' },
      { x: 3, z: 21, label: 'Restock the chiller' },
      { x: 8, z: 21, label: 'Clean the entrance' },
    ],
  },
  Hospitality: {
    name: 'Bella Cucina Restaurant',
    x: -15, z: 25,
    stations: [
      { x: -19, z: 24.5, label: 'Take a table order' },
      { x: -11, z: 24.5, label: 'Prep the kitchen pass' },
      { x: -17, z: 21, label: 'Serve a table' },
      { x: -12, z: 21, label: 'Clear and reset a table' },
    ],
  },
  Technology: {
    name: 'Quantum Tech Hub (east plaza)',
    x: 38, z: -38,
    stations: [
      { x: 34, z: -36, label: 'Deploy a build' },
      { x: 38, z: -36, label: 'Fix a server ticket' },
      { x: 36, z: -42, label: 'Code review' },
      { x: 38, z: -42.5, label: 'Customer demo' },
    ],
  },
  Finance: {
    name: 'AVERON Business Centre',
    x: 8, z: -36,
    stations: [
      { x: 4, z: -34, label: 'Review the portfolio' },
      { x: 12, z: -34, label: 'Client meeting' },
      { x: 5, z: -40, label: 'Reconcile accounts' },
      { x: 11, z: -40, label: 'File the quarterly report' },
    ],
  },
  'Real Estate': {
    name: 'Skyline Planning Office (west plaza)',
    x: -32, z: -38,
    stations: [
      { x: -36, z: -36, label: 'Walk the site' },
      { x: -28, z: -36, label: 'Review the blueprint' },
      { x: -35, z: -42, label: 'Client walkthrough' },
      { x: -29, z: -42, label: 'Submit the permit' },
    ],
  },
  Transport: {
    name: 'City Transit Hub',
    x: 70, z: 25,
    stations: [
      { x: 66, z: 24.5, label: 'Dispatch a route' },
      { x: 74, z: 24.5, label: 'Check the fleet board' },
      { x: 68, z: 21, label: 'Coordinate a driver' },
      { x: 73, z: 21, label: 'Sign off the manifest' },
    ],
  },
};

export interface HustleSpec {
  legs: JobLegSpec[];
  timeLimit: number;
  energy: number;
}

export const HUSTLE_ROUTES: Record<string, HustleSpec> = {
  express_delivery: {
    timeLimit: 150,
    energy: 6,
    legs: [
      { label: 'Pick up the parcel at the Business Centre', x: 8, z: -34, hold: 2 },
      { label: 'Deliver it to Metro Mart 24/7', x: 5, z: 24, hold: 2 },
    ],
  },
  freelance_design: {
    timeLimit: 120,
    energy: 8,
    legs: [{ label: 'Pitch your banner to the Grand Hotel', x: 25, z: 24, hold: 7 }],
  },
  street_photography: {
    timeLimit: 170,
    energy: 7,
    legs: [
      { label: 'Shoot the fountain at golden hour', x: -8, z: -16, hold: 3 },
      { label: 'Shoot the east plaza skyline', x: 30.5, z: -15.5, hold: 3 },
      { label: 'Shoot the boulevard crossing', x: 0, z: 17, hold: 3 },
    ],
  },
  market_consulting: {
    timeLimit: 150,
    energy: 9,
    legs: [
      { label: 'Audit the books at Metro Mart', x: 5, z: 24, hold: 5 },
      { label: 'Audit the stock at Bella Cucina', x: -15, z: 24, hold: 5 },
    ],
  },
};

/** Progressive income tax withheld from a gross payment. */
export function incomeTax(gross: number): number {
  const a = Math.min(gross, 200) * 0.1;
  const b = Math.max(0, Math.min(gross, 500) - 200) * 0.2;
  const c = Math.max(0, gross - 500) * 0.3;
  return Math.round((a + b + c) * 100) / 100;
}
