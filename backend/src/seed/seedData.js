// Seed data centered around Howrah / Kolkata (22.5958, 88.2636)
// GeoJSON coordinates strictly follow [longitude, latitude].

export const SEED_HOSPITALS = [
  {
    name: 'Howrah District Hospital',
    location: {
      type: 'Point',
      coordinates: [88.3168, 22.5877],
    },
    icuBedsAvailable: 6,
    traumaLevel: 1,
    bloodBankStock: {
      O_NEG: 8,
      O_POS: 16,
      A_POS: 12,
      B_POS: 14,
    },
  },
  {
    name: 'Narayana Superspeciality Hospital, Howrah',
    location: {
      type: 'Point',
      coordinates: [88.3082, 22.5675],
    },
    icuBedsAvailable: 7,
    traumaLevel: 2,
    bloodBankStock: {
      O_NEG: 6,
      O_POS: 14,
      A_POS: 10,
      B_POS: 11,
    },
  },
  {
    name: 'SSKM (IPGMER) Trauma Centre',
    location: {
      type: 'Point',
      coordinates: [88.3426, 22.5396],
    },
    icuBedsAvailable: 9,
    traumaLevel: 1,
    bloodBankStock: {
      O_NEG: 12,
      O_POS: 22,
      A_POS: 18,
      B_POS: 20,
    },
  },
  {
    name: 'Calcutta Medical College & Hospital',
    location: {
      type: 'Point',
      coordinates: [88.3627, 22.5736],
    },
    icuBedsAvailable: 5,
    traumaLevel: 1,
    bloodBankStock: {
      O_NEG: 9,
      O_POS: 19,
      A_POS: 15,
      B_POS: 13,
    },
  },
  {
    name: 'Apollo Multispeciality Hospital, Kolkata',
    location: {
      type: 'Point',
      coordinates: [88.4017, 22.5744],
    },
    icuBedsAvailable: 8,
    traumaLevel: 1,
    bloodBankStock: {
      O_NEG: 10,
      O_POS: 20,
      A_POS: 16,
      B_POS: 15,
    },
  },
];

export const SEED_AMBULANCES = [
  {
    callSign: 'WB-11-AMB-01',
    driverName: 'Rohan Das',
    status: 'AVAILABLE',
    location: {
      type: 'Point',
      coordinates: [88.2785, 22.5912],
    },
  },
  {
    callSign: 'WB-11-AMB-02',
    driverName: 'Arjun Sen',
    status: 'AVAILABLE',
    location: {
      type: 'Point',
      coordinates: [88.3035, 22.5754],
    },
  },
  {
    callSign: 'WB-02-AMB-03',
    driverName: 'Priya Nair',
    status: 'AVAILABLE',
    location: {
      type: 'Point',
      coordinates: [88.334, 22.568],
    },
  },
  {
    callSign: 'WB-04-AMB-04',
    driverName: 'Vikram Roy',
    status: 'AVAILABLE',
    location: {
      type: 'Point',
      coordinates: [88.252, 22.584],
    },
  },
  {
    callSign: 'WB-06-AMB-05',
    driverName: 'Meera Ghosh',
    status: 'AVAILABLE',
    location: {
      type: 'Point',
      coordinates: [88.369, 22.592],
    },
  },
];
