import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, FileJson, X } from 'lucide-react';
import { EASE_CLINICAL, SPRING_TACTILE } from './command-hub/motion';

export function buildFhirR4Bundle(incident) {
  if (!incident) return null;

  const t = incident.telemetry || {};
  const patientId = `patient-${incident._id}`;
  const encounterId = `encounter-${incident._id}`;
  const timestamp = incident.createdAt || new Date().toISOString();

  return {
    resourceType: 'Bundle',
    id: `rescue-life-fhir-${incident._id}`,
    meta: {
      source: 'Rescue Life EMS',
      lastUpdated: new Date().toISOString(),
      profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle|ndhm.in#6.5.0'],
    },
    type: 'document',
    timestamp,
    entry: [
      {
        fullUrl: `urn:uuid:${patientId}`,
        resource: {
          resourceType: 'Patient',
          id: patientId,
          meta: {
            profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/Patient'],
          },
          name: [{ text: incident.victimName }],
          telecom: [{ system: 'phone', value: incident.emergencyContact, use: 'mobile' }],
          extension: [
            {
              url: 'https://nrces.in/ndhm/fhir/r4/StructureDefinition/bloodGroup',
              valueString: incident.bloodGroup,
            },
          ],
        },
      },
      {
        fullUrl: `urn:uuid:${encounterId}`,
        resource: {
          resourceType: 'Encounter',
          id: encounterId,
          status: incident.status === 'DELIVERED' ? 'finished' : 'in-progress',
          class: {
            system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
            code: 'EMER',
            display: 'emergency',
          },
          priority: {
            coding: [
              {
                system: 'http://snomed.info/sct',
                code: incident.severity === 'CRITICAL' ? '24484000' : '6736007',
                display: incident.severity,
              },
            ],
          },
          subject: { reference: `urn:uuid:${patientId}` },
          serviceProvider: {
            display: incident.targetHospital?.name || 'Trauma Center',
          },
          reasonCode: [
            {
              text: incident.routingReason || 'Emergency Trauma Dispatch',
            },
          ],
        },
      },
      {
        fullUrl: `urn:uuid:obs-biomechanics-${incident._id}`,
        resource: {
          resourceType: 'Observation',
          status: 'final',
          category: [
            {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                  code: 'survey',
                  display: 'Crashworthiness Biomechanics Telemetry',
                },
              ],
            },
          ],
          code: {
            coding: [
              {
                system: 'http://loinc.org',
                code: '75469-4',
                display: 'Motor vehicle crash telemetry panel',
              },
            ],
          },
          subject: { reference: `urn:uuid:${patientId}` },
          effectiveDateTime: timestamp,
          component: [
            {
              code: { coding: [{ system: 'http://loinc.org', code: '92142-9', display: 'Delta-V' }] },
              valueQuantity: { value: t.deltaV ?? 54, unit: 'km/h' },
            },
            {
              code: { coding: [{ system: 'http://snomed.info/sct', code: '418021006', display: 'EN 1317 ASI' }] },
              valueString: `${t.asi ?? 2.25} (${t.asiGrade || 'Class C - Severe'})`,
            },
            {
              code: { coding: [{ system: 'http://snomed.info/sct', code: '419620001', display: 'Principal Direction of Force' }] },
              valueString: t.pdof || 'FRONT',
            },
            {
              code: { coding: [{ system: 'http://snomed.info/sct', code: '42525009', display: 'Propulsion & EV Status' }] },
              valueString: `${t.propulsionType || 'ICE'}${t.evThermalAlert ? ' (EV Thermal Alert)' : ''}`,
            },
            {
              code: { coding: [{ system: 'http://loinc.org', code: '72136-5', display: 'URGENCY P(MAIS 3+)' }] },
              valueQuantity: { value: t.pMais3Plus ?? 61, unit: '%' },
            },
            {
              code: { coding: [{ system: 'http://snomed.info/sct', code: '128462008', display: 'Head Injury Criterion (HIC15)' }] },
              valueQuantity: { value: t.hic15 ?? 240, unit: 'HIC15' },
            },
            {
              code: { coding: [{ system: 'http://snomed.info/sct', code: '246262007', display: 'Peak Rotational Acceleration' }] },
              valueQuantity: { value: t.rotationalAccelRadS2 ?? 2800, unit: 'rad/s2' },
            },
            {
              code: { coding: [{ system: 'http://snomed.info/sct', code: '272099008', display: 'Vehicle Occupant Count' }] },
              valueQuantity: { value: t.occupantCount ?? 1, unit: 'occupants' },
            },
            {
              code: { coding: [{ system: 'http://snomed.info/sct', code: '418138009', display: 'Corroborated Intake Sources' }] },
              valueString: `${incident.corroborationCount || 1}x (${(incident.sources || [incident.intakeSource || 'SMARTPHONE_SENSOR']).join(', ')})`,
            },
          ],
        },
      },
      {
        fullUrl: `urn:uuid:obs-triage-${incident._id}`,
        resource: {
          resourceType: 'Observation',
          status: 'final',
          code: {
            coding: [
              {
                system: 'http://loinc.org',
                code: '56839-4',
                display: 'Emergency medical services field triage assessment',
              },
            ],
          },
          subject: { reference: `urn:uuid:${patientId}` },
          effectiveDateTime: timestamp,
          valueString:
            incident.triageNotes?.length > 0
              ? incident.triageNotes.join('; ')
              : 'Initial crash dispatch — awaiting paramedic vital signs',
        },
      },
    ],
  };
}

export default function FhirBundleModal({ incident, onClose }) {
  const [copied, setCopied] = useState(false);

  const bundleJson = incident ? JSON.stringify(buildFhirR4Bundle(incident), null, 2) : '';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(bundleJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS context
    }
  };

  return (
    <AnimatePresence>
      {incident && (
        <motion.div
          key="fhir-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: EASE_CLINICAL }}
          onClick={onClose}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-light-primary/60 p-4 backdrop-blur-sm"
        >
          <motion.div
            key="fhir-dialog"
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.28, ease: EASE_CLINICAL }}
            onClick={(e) => e.stopPropagation()}
            className="card-elevated-shadow flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-rl-lg border border-light-outline bg-light-surface-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline px-gutter-lg py-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <div className="flex h-9 w-9 items-center justify-center rounded-rl-btn bg-light-primary-container text-status-info">
                  <FileJson className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-title text-title-md text-light-on-surface">
                    ABDM HL7 FHIR R4 Handover Bundle
                  </div>
                  <div className="font-mono text-mono-sm text-light-on-surface-muted">
                    Rescue Life EMS · ndhm.in#6.5.0 · Patient + Encounter + Observations
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  transition={SPRING_TACTILE}
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-rl-btn border border-operational-teal bg-operational-teal-surface px-3 py-1.5 font-label text-label-sm text-on-operational-teal-surface transition-opacity hover:opacity-90"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied ✓' : 'Copy JSON'}
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING_TACTILE}
                  onClick={onClose}
                  className="rounded-rl-btn border border-light-outline-strong bg-light-surface p-1.5 text-light-on-surface transition-colors hover:bg-light-surface-muted"
                  aria-label="Close FHIR modal"
                >
                  <X className="h-4 w-4" />
                </motion.button>
              </div>
            </div>

            <pre className="flex-1 overflow-auto bg-[#0f172a] p-gutter-md font-mono text-mono-sm leading-relaxed text-emerald-300">
              {bundleJson}
            </pre>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
