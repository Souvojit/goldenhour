import mongoose from 'mongoose';

const ambulanceSchema = new mongoose.Schema(
  {
    callSign: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    driverName: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['AVAILABLE', 'EN_ROUTE', 'BUSY'],
      default: 'AVAILABLE',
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
  },
  { timestamps: true }
);

ambulanceSchema.index({ location: '2dsphere' });

const Ambulance = mongoose.model('Ambulance', ambulanceSchema);
export default Ambulance;
