import { SignJWT, jwtVerify } from "jose";

export type AccessTokenPayload = {
  sub: string;
  orgId: string | null;
  isPlatformSuperAdmin: boolean;
};

export type JwtSigner = {
  signAccessToken: (payload: AccessTokenPayload) => Promise<string>;
  verifyAccessToken: (token: string) => Promise<AccessTokenPayload>;
};

export function createJwtSigner(secret: string, expiresIn: string): JwtSigner {
  const key = new TextEncoder().encode(secret);

  return {
    async signAccessToken(payload: AccessTokenPayload): Promise<string> {
      return new SignJWT({
        orgId: payload.orgId,
        isPlatformSuperAdmin: payload.isPlatformSuperAdmin,
      })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(payload.sub)
        .setIssuedAt()
        .setExpirationTime(expiresIn)
        .sign(key);
    },

    async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
      const { payload } = await jwtVerify(token, key);
      const sub = payload.sub;
      if (!sub) {
        throw new Error("JWT_MISSING_SUB");
      }
      return {
        sub,
        orgId: typeof payload.orgId === "string" ? payload.orgId : null,
        isPlatformSuperAdmin: payload.isPlatformSuperAdmin === true,
      };
    },
  };
}
