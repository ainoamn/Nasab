const SECRET_KEY = /secret|password|token|webhook/i;

export function maskGatewayConfig(config: Record<string, string>) {
  const masked: Record<string, string> = {};
  const secretsSet: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(config)) {
    if (SECRET_KEY.test(key)) {
      masked[key] = "";
      secretsSet[key] = Boolean(value);
    } else {
      masked[key] = value;
    }
  }
  return { config: masked, secretsSet };
}
