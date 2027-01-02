/** Obtain the existing local token for a user-initiated write, never in a URL. */
export async function consoleWriteHeaders(): Promise<Record<string,string>> {
  const response = await fetch("/api/console-token",{cache:"no-store"});
  if (!response.ok) throw new Error("无法取得本地操作授权");
  const {token} = await response.json();
  if (typeof token !== "string" || !token) throw new Error("无法取得本地操作授权");
  return {"Content-Type":"application/json","x-console-token":token};
}
