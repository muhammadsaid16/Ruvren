export interface BrokerConfig {
  host: string;
  port: number;
  path: string;
  secure: boolean;
}

const BROKER_STORAGE_KEY = "sync:broker:url";

export function defaultBroker(): BrokerConfig {
  const envHost = typeof process !== "undefined" ? process.env?.NEXT_PUBLIC_PEER_HOST : undefined;
  const envPort = typeof process !== "undefined" ? process.env?.NEXT_PUBLIC_PEER_PORT : undefined;
  const envPath = typeof process !== "undefined" ? process.env?.NEXT_PUBLIC_PEER_PATH : undefined;
  const envSecure = typeof process !== "undefined" ? process.env?.NEXT_PUBLIC_PEER_SECURE : undefined;

  return {
    host: envHost || "0.peerjs.com",
    port: envPort ? Number(envPort) : 443,
    path: envPath || "/",
    secure: envSecure ? envSecure !== "false" : true,
  };
}

export function parseBrokerAddress(input: string): BrokerConfig | null {
  const value = (input || "").trim();
  if (!value) return null;

  const withProtocol = /^[a-z]+:\/\//i.test(value) ? value : `https://${value}`;

  try {
    const url = new URL(withProtocol);
    return {
      host: url.hostname,
      port: url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80,
      path: url.pathname && url.pathname !== "/" ? url.pathname : "/",
      secure: url.protocol === "https:" || url.protocol === "wss:",
    };
  } catch {
    return null;
  }
}

export function describeBroker(broker: BrokerConfig): string {
  const scheme = broker.secure ? "https" : "http";
  const port =
    (broker.secure && broker.port === 443) || (!broker.secure && broker.port === 80)
      ? ""
      : `:${broker.port}`;
  return `${scheme}://${broker.host}${port}`;
}

export function loadBroker(): BrokerConfig {
  if (typeof window === "undefined" || !window.localStorage) return defaultBroker();
  try {
    const raw = window.localStorage.getItem(BROKER_STORAGE_KEY);
    if (raw) {
      if (raw.startsWith("{")) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.host === "string" && parsed.host) {
          return { ...defaultBroker(), ...parsed };
        }
      } else {
        const parsed = parseBrokerAddress(raw);
        if (parsed) return parsed;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return defaultBroker();
}

export function saveBroker(broker: BrokerConfig): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(BROKER_STORAGE_KEY, describeBroker(broker));
  } catch {
    // Ignore storage errors
  }
}

export function resetBroker(): BrokerConfig {
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(BROKER_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return defaultBroker();
}

export function getBrokerConfig(): {
  host?: string;
  port?: number;
  path?: string;
  secure?: boolean;
} {
  const broker = loadBroker();
  return {
    host: broker.host,
    port: broker.port,
    path: broker.path,
    secure: broker.secure,
  };
}
