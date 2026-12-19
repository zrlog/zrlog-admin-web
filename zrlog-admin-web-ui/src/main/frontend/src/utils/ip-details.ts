import ipaddr from "ipaddr.js";

export function parseIp(value: string) {
    if (!value || value.length > 45 || !/^[a-fA-F0-9:.]+$/.test(value)) return;
    if (value.includes(".") && !ipaddr.IPv4.isValidFourPartDecimal(value.slice(value.lastIndexOf(":") + 1))) return;
    if (!value.includes(":") && !value.includes(".")) return;
    if (!ipaddr.isValid(value)) return;
    const address = ipaddr.process(value);
    const range = address.range();
    const kind =
        range === "loopback"
            ? "loopback"
            : range === "private" || range === "uniqueLocal"
            ? "private"
            : range === "unicast" && (address.kind() === "ipv4" || (address.toByteArray()[0] & 224) === 32)
            ? "public"
            : "special";
    return { ip: address.toString(), version: address.kind() === "ipv4" ? "IPv4" : "IPv6", kind } as const;
}

export type IpDetails = { location: string; company: string; asn: string; timezone: string; hostname: string };
export async function lookupIp(
    value: string,
    request: (ip: string) => Promise<Record<string, string>>
): Promise<IpDetails> {
    const address = parseIp(value);
    if (address?.kind !== "public") throw new Error("non-public");
    const { ip } = address;
    const data = await request(ip);
    if (data?.error === "quota") throw new Error("quota");
    if (typeof data?.ip !== "string" || parseIp(data.ip)?.ip !== ip || data.error || data.is_bogon)
        throw new Error("invalid");
    const text = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 255) : "");
    const details = {
        location: Array.from(new Set([data.country, data.region, data.city].map(text).filter(Boolean))).join(" · "),
        company: text(data.company),
        asn: text(data.asn),
        timezone: text(data.timezone),
        hostname: text(data.hostname),
    };
    if (!Object.values(details).some(Boolean)) throw new Error("empty");
    return details;
}
