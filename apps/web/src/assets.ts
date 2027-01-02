export const assetRequest = (request: Request): RequestInit => {
  const headers = new Headers();
  const validator = request.headers.get("If-None-Match");
  if (validator) {
    headers.set("If-None-Match", validator);
  }
  return { headers, method: request.method };
};

export const served = (asset: Response) => asset.ok || asset.status === 304;
