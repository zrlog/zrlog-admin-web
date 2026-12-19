import { expect, jest, test } from "@jest/globals";
import { lookupIp, parseIp } from "./ip-details";
test.each([
    "127.0.0.1",
    "::1",
    "::ffff:192.168.1.1",
    "10.0.0.1",
    "100.64.0.1",
    "fe80::1",
    "2001:db8::1",
    "fc00::1",
    "8.8.8.8, 1.1.1.1",
    "1234",
    "8.8.8.8:80",
    "localhost",
])("never sends %s to the service", async (ip) => {
    const request = jest.fn(async () => ({}));
    await expect(lookupIp(ip, request)).rejects.toThrow("non-public");
    expect(request).not.toHaveBeenCalled();
});
test("submits only a normalized public IP", async () => {
    expect(parseIp("2606:4700:4700::1111")?.kind).toBe("public");
    const request = jest.fn(async (ip: string) => ({ ip, country: "US", asn: "AS15169" }));
    expect(await lookupIp("::ffff:8.8.8.8", request)).toMatchObject({ location: "US", asn: "AS15169" });
    expect(request).toHaveBeenCalledWith("8.8.8.8");
});
test("rejects quota errors and mismatched IPs", async () => {
    await expect(lookupIp("1.1.1.1", async () => ({ error: "quota" }))).rejects.toThrow("quota");
    await expect(lookupIp("1.1.1.1", async () => ({ ip: "8.8.8.8" }))).rejects.toThrow("invalid");
});
