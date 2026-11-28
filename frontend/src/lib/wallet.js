// Freighter (the Stellar browser wallet) — v5 API. Strata never sees a secret
// key: it hands Freighter an unsigned transaction and gets back a signature.
import { isConnected, requestAccess, getAddress, getNetworkDetails, signTransaction } from "@stellar/freighter-api";

export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
export const FREIGHTER_URL = "https://www.freighter.app/";

export class WalletError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const msg = (e) => (typeof e === "string" ? e : e?.message ?? "Freighter returned an error");

export async function hasFreighter() {
  try {
    const r = await isConnected();
    return !!r?.isConnected;
  } catch {
    return false;
  }
}

export async function connectWallet() {
  if (!(await hasFreighter())) {
    throw new WalletError("not_installed", "Freighter wasn't detected in this browser. Make sure the Freighter extension is installed and enabled, then refresh this page.");
  }
  const r = await requestAccess();
  if (r.error || !r.address) throw new WalletError("denied", r.error ? msg(r.error) : "Freighter did not share an address.");
  return r.address;
}

// The address Freighter has selected right now, without prompting.
export async function currentAddress() {
  try {
    const r = await getAddress();
    return r?.address || null;
  } catch {
    return null;
  }
}

export async function walletNetwork() {
  const r = await getNetworkDetails();
  if (r.error) throw new WalletError("network_unknown", msg(r.error));
  return { name: r.network, passphrase: r.networkPassphrase, onTestnet: r.networkPassphrase === TESTNET_PASSPHRASE };
}

export async function ensureTestnet() {
  const n = await walletNetwork();
  if (!n.onTestnet) {
    throw new WalletError(
      "wrong_network",
      `Freighter is set to ${n.name || "another network"}. Open Freighter → Settings → Network and choose Testnet.`,
    );
  }
}

// Sign a transaction with the given account. Throws WalletError on rejection.
export async function signXdr(xdr, address) {
  await ensureTestnet();
  const active = await currentAddress();
  if (address && active && active !== address) {
    throw new WalletError(
      "wrong_account",
      `Freighter's active account is ${active.slice(0, 4)}…${active.slice(-4)}, but this needs ${address.slice(0, 4)}…${address.slice(-4)}. Switch accounts in Freighter.`,
    );
  }
  const r = await signTransaction(xdr, { networkPassphrase: TESTNET_PASSPHRASE, address });
  if (r.error || !r.signedTxXdr) {
    const m = r.error ? msg(r.error) : "";
    throw new WalletError("rejected", /reject|declin|denied|cancel/i.test(m) || !m ? "You declined the request in Freighter." : m);
  }
  return r.signedTxXdr;
}
