import mongoose from 'mongoose';

const hospitalSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
        required: true,
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true,
        validate: {
          validator: (coords) => Array.isArray(coords) && coords.length === 2,
          message: 'Coordinates must be [lng, lat]',
        },
      },
    },
    icuBedsAvailable: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    traumaLevel: {
      type: Number,
      enum: [1, 2, 3],
      default: 1,
    },
    hasCT: {
      type: Boolean,
      default: true,
    },
    hasNeuro: {
      type: Boolean,
      default: false,
    },
    pmRahatEmpaneled: {
      type: Boolean,
      default: true,
    },
    bloodBankStock: {
      O_NEG: { type: Number, default: 0, min: 0 },
      O_POS: { type: Number, default: 0, min: 0 },
      A_POS: { type: Number, default: 0, min: 0 },
      B_POS: { type: Number, default: 0, min: 0 },
    },
  },
  { timestamps: true }
);

hospitalSchema.index({ location: '2dsphere' });

const Hospital = mongoose.model('Hospital', hospitalSchema);
export default Hospital;
