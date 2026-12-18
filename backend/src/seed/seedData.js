// Seed data centered around Howrah / Kolkata (22.5825, 88.3105)
// GeoJSON coordinates strictly follow [longitude, latitude].

export const SEED_HOSPITALS = [
  {
    name: 'Shibpur Urban Stabilization Clinic',
    location: {
      type: 'Point',
      coordinates: [88.3118, 22.5805], // ~250m from Howrah Maidan crash site (Level III)
    },
    icuBedsAvailable: 2,
    traumaLevel: 3,
    hasCT: false,
    hasNeuro: false,
    pmRahatEmpaneled: true,
    bloodBankStock: {
      O_NEG: 2,
      O_POS: 4,
      A_POS: 3,
      B_POS: 3,
    },
  },
  {
    name: 'Howrah District Hospital',
    location: {
      type: 'Point',
      coordinates: [88.3168, 22.5877], // ~860m from Howrah Maidan crash site (Level I)
    },
    icuBedsAvailable: 6,
    traumaLevel: 1,
    hasCT: true,
    hasNeuro: true,
    pmRahatEmpaneled: true,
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
      coordinates: [88.3082, 22.5675], // Level II surgical + CT
    },
    icuBedsAvailable: 7,
    traumaLevel: 2,
    hasCT: true,
    hasNeuro: false,
    pmRahatEmpaneled: true,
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
      coordinates: [88.3426, 22.5396], // Level I apex trauma center
    },
    icuBedsAvailable: 9,
    traumaLevel: 1,
    hasCT: true,
    hasNeuro: true,
    pmRahatEmpaneled: true,
    bloodBankStock: {
      O_NEG: 12,
      O_POS: 22,
      A_POS: 18,
      B_POS: 20,
    },
  },
  {
    name: 'Apollo Multispeciality Hospital, Kolkata',
    location: {
      type: 'Point',
      coordinates: [88.4017, 22.5744], // Level I trauma center
    },
    icuBedsAvailable: 8,
    traumaLevel: 1,
    hasCT: true,
    hasNeuro: true,
    pmRahatEmpaneled: true,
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
