import type { LivenessStatus } from "@/lib/domain/identity";

/**
 * Replaceable biometric provider. The app never decides liveness or face
 * similarity itself: a provider does, server-side. Swap AWS Rekognition for
 * FaceTec / iProov / Azure by implementing this interface.
 */
export interface LivenessResult {
  status: LivenessStatus;
  /** 0-100 */
  confidence: number | null;
  /** The provider's best frame of the live face (JPEG), used for matching. */
  referenceImage: Uint8Array | null;
}

export interface ClientStreamingConfig {
  provider: string;
  region: string;
  /** Short-lived credentials that can only start a liveness stream. */
  credentials: { accessKeyId: string; secretAccessKey: string; sessionToken: string; expiration: string };
}

export interface FaceMatch {
  subjectId: string;
  externalId: string | null;
  similarity: number;
}

export class ProviderFaceNotFoundError extends Error {
  constructor(message = "No face found in image") {
    super(message);
    this.name = "ProviderFaceNotFoundError";
  }
}

export interface BiometricProvider {
  readonly id: string;
  readonly region: string;
  /** Collection that holds the face vectors of one organization. */
  collectionFor(organizationId: string): string;
  createLivenessSession(clientRequestToken: string): Promise<string>;
  clientConfig(): Promise<ClientStreamingConfig>;
  getLivenessResult(sessionId: string): Promise<LivenessResult>;
  /** Stores the face vector (not the image) and returns its opaque id. */
  indexFace(collectionId: string, image: Uint8Array, externalId: string): Promise<{ subjectId: string; quality: Record<string, unknown> }>;
  /** Throws ProviderFaceNotFoundError when the image holds no face. */
  searchFace(collectionId: string, image: Uint8Array, threshold: number): Promise<FaceMatch[]>;
  deleteFaces(collectionId: string, subjectIds: string[]): Promise<void>;
}
