// The product name lives here and nowhere else, so a rename is one line.
export const BRAND = "Strata";
export const NETWORK_LABEL = "Stellar testnet";
export const EXPLORER = "https://stellar.expert/explorer/testnet";

export const explorerTx = (hash) => `${EXPLORER}/tx/${hash}`;
export const explorerAccount = (address) => `${EXPLORER}/account/${address}`;
