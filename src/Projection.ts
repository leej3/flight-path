import * as THREE from 'three'
import { latLngToVector3, vector3ToLatLng, clamp } from './Utils.ts'

export type ProjectionType =
  | 'globe'
  | 'equirectangular'
  | 'mercator'
  | 'lambert'
  | 'azimuthal'
  | 'flatworld'

export interface ProjectionDefinition {
  id: ProjectionType;
  label: string;
  description: string;
  isGlobe: boolean;
}

const DEG2RAD = Math.PI / 180
const RAD2DEG = 180 / Math.PI
const MERCATOR_LAT_LIMIT = 89.5

export const PROJECTION_DEFINITIONS: ProjectionDefinition[] = [
  {
    id: 'globe',
    label: 'Globe (3D)',
    description: 'Full 3D sphere preserving distances along great-circle routes.',
    isGlobe: true
  },
  {
    id: 'equirectangular',
    label: 'Equirectangular (2D)',
    description: 'Simple cylindrical projection preserving distances along meridians.',
    isGlobe: false
  },
  {
    id: 'mercator',
    label: 'Mercator (2D)',
    description: 'Conformal cylindrical projection preserving angles locally.',
    isGlobe: false
  },
  {
    id: 'lambert',
    label: 'Lambert Equal-Area (2D)',
    description: 'Cylindrical equal-area projection preserving surface area.',
    isGlobe: false
  },
  {
    id: 'azimuthal',
    label: 'Azimuthal Equidistant (2D)',
    description: 'Planar projection preserving distances from the center point.',
    isGlobe: false
  },
  {
    id: 'flatworld',
    label: 'Flatworld (2D)',
    description: 'Custom bounded map ensuring all paths stay within the map rectangle.',
    isGlobe: false
  }
]

export function findProjectionDefinitionByLabel(label: string): ProjectionDefinition | undefined {
  return PROJECTION_DEFINITIONS.find(definition => definition.label === label)
}

export function getProjectionDefinition(id: ProjectionType): ProjectionDefinition {
  const definition = PROJECTION_DEFINITIONS.find(item => item.id === id)
  if (!definition) {
    throw new Error(`Unknown projection: ${id}`)
  }
  return definition
}

export function projectLatLngToVector3(
  lat: number,
  lng: number,
  radius: number,
  projection: ProjectionType,
  altitude: number = 0
): THREE.Vector3 {
  const latRad = lat * DEG2RAD
  const lngRad = lng * DEG2RAD

  if (projection === 'globe') {
    return latLngToVector3(lat, lng, radius + altitude)
  }

  switch (projection) {
    case 'equirectangular':
    case 'flatworld': {
      const x = radius * lngRad
      const y = radius * latRad
      const z = altitude
      return new THREE.Vector3(x, y, z)
    }
    case 'mercator': {
      const clampedLat = clamp(lat, -MERCATOR_LAT_LIMIT, MERCATOR_LAT_LIMIT)
      const latRadians = clampedLat * DEG2RAD
      const x = radius * lngRad
      const y = radius * Math.log(Math.tan(Math.PI / 4 + latRadians / 2))
      const z = altitude
      return new THREE.Vector3(x, y, z)
    }
    case 'lambert': {
      const x = radius * lngRad
      const y = radius * Math.sin(latRad)
      const z = altitude
      return new THREE.Vector3(x, y, z)
    }
    case 'azimuthal': {
      const sinLat = Math.sin(latRad)
      const cosLat = Math.cos(latRad)
      const cosLng = Math.cos(lngRad)
      const centralAngle = Math.acos(clamp(cosLat * cosLng, -1, 1))
      const sinC = Math.sin(centralAngle)
      const k = centralAngle === 0 ? 1 : centralAngle / sinC
      const x = radius * k * cosLat * Math.sin(lngRad)
      const y = radius * (centralAngle === 0 ? 0 : k * sinLat)
      const z = altitude
      return new THREE.Vector3(x, y, z)
    }
    default:
      throw new Error(`Unsupported projection ${projection}`)
  }
}

export function convertVector3BetweenProjections(
  point: THREE.Vector3,
  radius: number,
  from: ProjectionType,
  to: ProjectionType
): THREE.Vector3 {
  if (from === to) {
    return point.clone()
  }

  const { lat, lng, altitude } = extractLatLngAltitude(point, radius, from)
  return projectLatLngToVector3(lat, lng, radius, to, altitude)
}

export function extractLatLngAltitude(
  point: THREE.Vector3,
  radius: number,
  projection: ProjectionType
): { lat: number; lng: number; altitude: number } {
  if (projection === 'globe') {
    const latLng = vector3ToLatLng(point, radius)
    const altitude = Math.max(0, point.length() - radius)
    return { lat: latLng.lat, lng: latLng.lng, altitude }
  }

  const latLng = inverseProjectToLatLng(point, radius, projection)
  const altitude = Math.max(0, point.z)
  return { ...latLng, altitude }
}

export function inverseProjectToLatLng(
  point: THREE.Vector3,
  radius: number,
  projection: ProjectionType
): { lat: number; lng: number } {
  if (projection === 'globe') {
    return vector3ToLatLng(point, radius)
  }

  switch (projection) {
    case 'equirectangular':
    case 'flatworld': {
      const lat = THREE.MathUtils.radToDeg(point.y / radius)
      const lng = THREE.MathUtils.radToDeg(point.x / radius)
      return { lat, lng }
    }
    case 'mercator': {
      const lng = THREE.MathUtils.radToDeg(point.x / radius)
      const lat = THREE.MathUtils.radToDeg(
        2 * Math.atan(Math.exp(point.y / radius)) - Math.PI / 2
      )
      return { lat: clamp(lat, -MERCATOR_LAT_LIMIT, MERCATOR_LAT_LIMIT), lng }
    }
    case 'lambert': {
      const lng = THREE.MathUtils.radToDeg(point.x / radius)
      const ratio = clamp(point.y / radius, -1, 1)
      const lat = THREE.MathUtils.radToDeg(Math.asin(ratio))
      return { lat, lng }
    }
    case 'azimuthal': {
      const rho = Math.sqrt(point.x * point.x + point.y * point.y)
      if (rho < 1e-6) {
        return { lat: 0, lng: 0 }
      }
      const c = rho / radius
      const sinC = Math.sin(c)
      const cosC = Math.cos(c)
      const lat = Math.asin(clamp((point.y * sinC) / rho, -1, 1))
      const lng = Math.atan2(point.x * sinC, rho * cosC)
      return {
        lat: lat * RAD2DEG,
        lng: lng * RAD2DEG
      }
    }
    default:
      throw new Error(`Unsupported projection ${projection}`)
  }
}

export function isGlobeProjection(projection: ProjectionType): boolean {
  return projection === 'globe'
}

export function listProjectionLabels(): string[] {
  return PROJECTION_DEFINITIONS.map(definition => definition.label)
}
