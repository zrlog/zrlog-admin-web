// Browser-only password derivation shared with the encrypted offline-copy format.
export const passwordSalt = () => crypto.getRandomValues(new Uint8Array(16));
export const passwordBytes = (value: string) => new TextEncoder().encode(value);

export async function derivePasswordKey(secret: string, salt: Uint8Array<ArrayBuffer>) {
    const material = await crypto.subtle.importKey("raw", passwordBytes(secret), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
        {name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt},
        material, {name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]
    );
}
