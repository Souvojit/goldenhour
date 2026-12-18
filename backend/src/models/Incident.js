import mongoose from 'mongoose';

const incidentSchema = new mongoose.Schema({
  victimName: {
    type: String,
    required: true,
    trim: true,
  },
  bloodGroup: {
    type: String,
    required: true,
    trim: true,
    default: 'O+',
  },
  emergencyContact: {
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
  severity: {
    type: String,
    enum: ['LOW', 'MODERATE', 'CRITICAL'],
    default: 'CRITICAL',
  },
  triageNotes: {
    type: [String],
    default: [],
  },
  reportedBy: {
    type: String,
    enum: ['SELF', 'BYSTANDER'],
    default: 'SELF',
  },
  bystanderNote: {
    type: String,
    default: '',
    trim: true,
  },
  assignedAmbulance: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ambulance',
    default: null,
  },
  targetHospital: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Hospital',
    default: null,
  },
  status: {
    type: String,
    enum: ['ACTIVE', 'PICKED_UP', 'DELIVERED'],
    default: 'ACTIVE',
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

incidentSchema.index({ location: '2dsphere' });

const Incident = mongoose.model('Incident', incidentSchema);
export default Incident;
