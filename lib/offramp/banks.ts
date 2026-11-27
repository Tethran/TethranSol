/** Major Nigerian commercial banks (CBN 3-digit codes). Not exhaustive. */
export type NigerianBank = { code: string; name: string };

export const NIGERIAN_BANKS: NigerianBank[] = [
  { code: "044", name: "Access Bank" },
  { code: "063", name: "Access Bank (Diamond)" },
  { code: "023", name: "Citibank Nigeria" },
  { code: "050", name: "Ecobank Nigeria" },
  { code: "070", name: "Fidelity Bank" },
  { code: "011", name: "First Bank of Nigeria" },
  { code: "214", name: "First City Monument Bank" },
  { code: "058", name: "Guaranty Trust Bank" },
  { code: "030", name: "Heritage Bank" },
  { code: "301", name: "Jaiz Bank" },
  { code: "082", name: "Keystone Bank" },
  { code: "090405", name: "Moniepoint MFB" },
  { code: "565", name: "Carbon (One Finance)" },
  { code: "100", name: "Suntrust Bank" },
  { code: "032", name: "Union Bank of Nigeria" },
  { code: "033", name: "United Bank for Africa" },
  { code: "215", name: "Unity Bank" },
  { code: "035", name: "Wema Bank" },
  { code: "057", name: "Zenith Bank" },
  { code: "101", name: "Providus Bank" },
  { code: "102", name: "Titan Trust Bank" },
  { code: "068", name: "Standard Chartered Bank" },
  { code: "076", name: "Polaris Bank" },
  { code: "221", name: "Stanbic IBTC Bank" },
  { code: "232", name: "Sterling Bank" },
  { code: "000", name: "Other / not listed" },
];

export function findBank(code: string): NigerianBank | undefined {
  return NIGERIAN_BANKS.find((b) => b.code === code);
}

/** Nigerian Uniform Bank Account Number is 10 digits. We do not run the check-digit here. */
export function isNuban(value: string): boolean {
  return /^\d{10}$/.test(value.trim());
}
