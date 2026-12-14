import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { AwsRekognitionProvider } = await import("./aws-rekognition");
const { ProviderFaceNotFoundError } = await import("./provider");

const cfg = { region: "ap-northeast-1", accessKeyId: "AKIAEXAMPLEEXAMPLE", secretAccessKey: "x".repeat(40), collectionPrefix: "absensi" };

function fakeClient(responses: Record<string, unknown | ((input: unknown) => unknown)>) {
  const calls: { name: string; input: Record<string, unknown> }[] = [];
  return {
    calls,
    send: vi.fn(async (command: unknown) => {
      const cmd = command as { constructor: { name: string }; input: Record<string, unknown> };
      const name = cmd.constructor.name;
      calls.push({ name, input: cmd.input });
      const r = responses[name];
      const v = typeof r === "function" ? (r as (i: unknown) => unknown)(cmd.input) : r;
      if (v instanceof Error) throw v;
      return v;
    }),
  };
}

const named = (name: string) => Object.assign(new Error(name), { name });

describe("AwsRekognitionProvider (request mapping, AWS mocked)", () => {
  it("creates liveness sessions without audit images", async () => {
    const rek = fakeClient({ CreateFaceLivenessSessionCommand: { SessionId: "s-1" } });
    const p = new AwsRekognitionProvider(cfg, { rekognition: rek, sts: fakeClient({}) });
    expect(await p.createLivenessSession("tok")).toBe("s-1");
    expect(rek.calls[0].input).toMatchObject({ ClientRequestToken: "tok", Settings: { AuditImagesLimit: 0 } });
  });

  it("hands the browser stream-only credentials", async () => {
    const sts = fakeClient({
      GetFederationTokenCommand: { Credentials: { AccessKeyId: "A", SecretAccessKey: "B", SessionToken: "C", Expiration: new Date(0) } },
    });
    const p = new AwsRekognitionProvider(cfg, { rekognition: fakeClient({}), sts });
    const c = await p.clientConfig();
    expect(c.credentials).toMatchObject({ accessKeyId: "A", sessionToken: "C" });
    const policy = JSON.parse(sts.calls[0].input.Policy as string);
    expect(policy.Statement[0].Action).toEqual(["rekognition:StartFaceLivenessSession"]);
  });

  it("maps liveness results", async () => {
    const bytes = new Uint8Array([1, 2]);
    const rek = fakeClient({ GetFaceLivenessSessionResultsCommand: { Status: "SUCCEEDED", Confidence: 98.5, ReferenceImage: { Bytes: bytes } } });
    const p = new AwsRekognitionProvider(cfg, { rekognition: rek, sts: fakeClient({}) });
    expect(await p.getLivenessResult("s")).toEqual({ status: "succeeded", confidence: 98.5, referenceImage: bytes });
  });

  it("creates the organization collection on first enrollment", async () => {
    let first = true;
    const rek = fakeClient({
      IndexFacesCommand: () => {
        if (first) {
          first = false;
          return named("ResourceNotFoundException");
        }
        return { FaceRecords: [{ Face: { FaceId: "f-1", Confidence: 99 } }] };
      },
      CreateCollectionCommand: {},
    });
    const p = new AwsRekognitionProvider(cfg, { rekognition: rek, sts: fakeClient({}) });
    const r = await p.indexFace(p.collectionFor("org-1"), new Uint8Array([1]), "emp-1");
    expect(r.subjectId).toBe("f-1");
    expect(rek.calls.map((c) => c.name)).toEqual(["IndexFacesCommand", "CreateCollectionCommand", "IndexFacesCommand"]);
    expect(rek.calls[1].input).toEqual({ CollectionId: "absensi-org-1" });
  });

  it("reports images without a face", async () => {
    const rek = fakeClient({ SearchFacesByImageCommand: named("InvalidParameterException"), IndexFacesCommand: { FaceRecords: [] } });
    const p = new AwsRekognitionProvider(cfg, { rekognition: rek, sts: fakeClient({}) });
    await expect(p.searchFace("c", new Uint8Array([1]), 95)).rejects.toBeInstanceOf(ProviderFaceNotFoundError);
    await expect(p.indexFace("c", new Uint8Array([1]), "e")).rejects.toBeInstanceOf(ProviderFaceNotFoundError);
  });

  it("returns matches with similarity", async () => {
    const rek = fakeClient({
      SearchFacesByImageCommand: { FaceMatches: [{ Similarity: 99.2, Face: { FaceId: "f-1", ExternalImageId: "emp-1" } }] },
    });
    const p = new AwsRekognitionProvider(cfg, { rekognition: rek, sts: fakeClient({}) });
    expect(await p.searchFace("c", new Uint8Array([1]), 95)).toEqual([{ subjectId: "f-1", externalId: "emp-1", similarity: 99.2 }]);
  });
});
