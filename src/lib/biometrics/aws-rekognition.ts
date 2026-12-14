import "server-only";
import {
  CreateCollectionCommand,
  CreateFaceLivenessSessionCommand,
  DeleteFacesCommand,
  GetFaceLivenessSessionResultsCommand,
  IndexFacesCommand,
  InvalidParameterException,
  RekognitionClient,
  ResourceNotFoundException,
  SearchFacesByImageCommand,
} from "@aws-sdk/client-rekognition";
import { GetFederationTokenCommand, STSClient } from "@aws-sdk/client-sts";
import type { LivenessStatus } from "@/lib/domain/identity";
import { ProviderFaceNotFoundError, type BiometricProvider, type ClientStreamingConfig, type LivenessResult } from "./provider";

export interface AwsRekognitionConfig {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  collectionPrefix: string;
}

type Sender = { send: (command: unknown) => Promise<unknown> };

/** Policy attached to the browser's temporary credentials: start a liveness stream, nothing else. */
const STREAM_ONLY_POLICY = JSON.stringify({
  Version: "2012-10-17",
  Statement: [{ Effect: "Allow", Action: ["rekognition:StartFaceLivenessSession"], Resource: "*" }],
});

export class AwsRekognitionProvider implements BiometricProvider {
  readonly id = "aws-rekognition";
  readonly region: string;
  private readonly rekognition: Sender;
  private readonly sts: Sender;
  private readonly prefix: string;

  constructor(cfg: AwsRekognitionConfig, clients?: { rekognition?: Sender; sts?: Sender }) {
    this.region = cfg.region;
    this.prefix = cfg.collectionPrefix;
    const credentials = { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey };
    this.rekognition = clients?.rekognition ?? (new RekognitionClient({ region: cfg.region, credentials }) as unknown as Sender);
    this.sts = clients?.sts ?? (new STSClient({ region: cfg.region, credentials }) as unknown as Sender);
  }

  collectionFor(organizationId: string): string {
    return `${this.prefix}-${organizationId}`;
  }

  async createLivenessSession(clientRequestToken: string): Promise<string> {
    const out = (await this.rekognition.send(
      new CreateFaceLivenessSessionCommand({
        ClientRequestToken: clientRequestToken,
        // No audit images and no S3 output: the reference frame is returned once and never stored by AWS for us.
        Settings: { AuditImagesLimit: 0 },
      }),
    )) as { SessionId?: string };
    if (!out.SessionId) throw new Error("Rekognition returned no SessionId");
    return out.SessionId;
  }

  async clientConfig(): Promise<ClientStreamingConfig> {
    const out = (await this.sts.send(
      new GetFederationTokenCommand({ Name: "absensi-liveness", DurationSeconds: 900, Policy: STREAM_ONLY_POLICY }),
    )) as { Credentials?: { AccessKeyId?: string; SecretAccessKey?: string; SessionToken?: string; Expiration?: Date } };
    const c = out.Credentials;
    if (!c?.AccessKeyId || !c.SecretAccessKey || !c.SessionToken) throw new Error("STS returned no credentials");
    return {
      provider: this.id,
      region: this.region,
      credentials: {
        accessKeyId: c.AccessKeyId,
        secretAccessKey: c.SecretAccessKey,
        sessionToken: c.SessionToken,
        expiration: (c.Expiration ?? new Date(Date.now() + 900_000)).toISOString(),
      },
    };
  }

  async getLivenessResult(sessionId: string): Promise<LivenessResult> {
    const out = (await this.rekognition.send(new GetFaceLivenessSessionResultsCommand({ SessionId: sessionId }))) as {
      Status?: string;
      Confidence?: number;
      ReferenceImage?: { Bytes?: Uint8Array };
    };
    const map: Record<string, LivenessStatus> = {
      SUCCEEDED: "succeeded",
      FAILED: "failed",
      EXPIRED: "expired",
      CREATED: "in_progress",
      IN_PROGRESS: "in_progress",
    };
    return {
      status: map[out.Status ?? ""] ?? "in_progress",
      confidence: typeof out.Confidence === "number" ? out.Confidence : null,
      referenceImage: out.ReferenceImage?.Bytes ?? null,
    };
  }

  async indexFace(collectionId: string, image: Uint8Array, externalId: string) {
    const run = () =>
      this.rekognition.send(
        new IndexFacesCommand({
          CollectionId: collectionId,
          Image: { Bytes: image },
          ExternalImageId: externalId,
          MaxFaces: 1,
          QualityFilter: "HIGH",
        }),
      ) as Promise<{
        FaceRecords?: { Face?: { FaceId?: string; Confidence?: number }; FaceDetail?: { Quality?: { Brightness?: number; Sharpness?: number } } }[];
        UnindexedFaces?: { Reasons?: string[] }[];
      }>;
    let out;
    try {
      out = await run();
    } catch (e) {
      if (!(e instanceof ResourceNotFoundException) && (e as { name?: string }).name !== "ResourceNotFoundException") throw e;
      await this.ensureCollection(collectionId);
      out = await run();
    }
    const face = out.FaceRecords?.[0];
    if (!face?.Face?.FaceId) {
      throw new ProviderFaceNotFoundError(`Face not indexed: ${(out.UnindexedFaces?.[0]?.Reasons ?? []).join(",") || "no face"}`);
    }
    return {
      subjectId: face.Face.FaceId,
      quality: {
        detection_confidence: face.Face.Confidence ?? null,
        brightness: face.FaceDetail?.Quality?.Brightness ?? null,
        sharpness: face.FaceDetail?.Quality?.Sharpness ?? null,
      },
    };
  }

  async searchFace(collectionId: string, image: Uint8Array, threshold: number) {
    try {
      const out = (await this.rekognition.send(
        new SearchFacesByImageCommand({ CollectionId: collectionId, Image: { Bytes: image }, FaceMatchThreshold: threshold, MaxFaces: 5 }),
      )) as { FaceMatches?: { Similarity?: number; Face?: { FaceId?: string; ExternalImageId?: string } }[] };
      return (out.FaceMatches ?? [])
        .filter((m) => m.Face?.FaceId)
        .map((m) => ({ subjectId: m.Face!.FaceId!, externalId: m.Face!.ExternalImageId ?? null, similarity: m.Similarity ?? 0 }));
    } catch (e) {
      const name = (e as { name?: string }).name;
      if (e instanceof ResourceNotFoundException || name === "ResourceNotFoundException") return [];
      // Rekognition answers "no faces in the image" with InvalidParameterException.
      if (e instanceof InvalidParameterException || name === "InvalidParameterException") throw new ProviderFaceNotFoundError();
      throw e;
    }
  }

  async deleteFaces(collectionId: string, subjectIds: string[]) {
    if (!subjectIds.length) return;
    try {
      await this.rekognition.send(new DeleteFacesCommand({ CollectionId: collectionId, FaceIds: subjectIds }));
    } catch (e) {
      if (e instanceof ResourceNotFoundException || (e as { name?: string }).name === "ResourceNotFoundException") return;
      throw e;
    }
  }

  private async ensureCollection(collectionId: string) {
    try {
      await this.rekognition.send(new CreateCollectionCommand({ CollectionId: collectionId }));
    } catch (e) {
      if ((e as { name?: string }).name !== "ResourceAlreadyExistsException") throw e;
    }
  }
}
