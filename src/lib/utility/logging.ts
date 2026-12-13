// deno-lint-ignore-file no-explicit-any
import type { Result } from "$lib/types.ts";

// Mask sensitive data in logs to prevent accidental exposure
function maskSensitiveData(obj: any): any {
  if (typeof obj !== "object" || obj === null) return obj;
  if (Array.isArray(obj)) return obj.map(maskSensitiveData);

  const masked: Record<string, any> = {};
  const sensitiveKeys = [
    "token", "api_key", "apikey", "secret", "password", "access_token",
    "authorization", "Authorization", "Token", "refresh_token",
  ];

  for (const [key, value] of Object.entries(obj)) {
    if (sensitiveKeys.some((sk) => key.toLowerCase().includes(sk.toLowerCase()))) {
      if (typeof value === "string" && value.length > 6) {
        masked[key] = value.substring(0, 6) + "****";
      } else {
        masked[key] = "****";
      }
    } else {
      masked[key] = maskSensitiveData(value);
    }
  }
  return masked;
}

export function log(id: string, data: any) {
  console.log(`%c[${id}]%c logged:`, "color:cyan", "color:pink", maskSensitiveData(data));
}

export function logAndReturn<R>(id: string, result: R): R {
  // @ts-ignore: generics
  const isResult = typeof result.success == "boolean";
  if (!isResult) {
    console.log(
      `%c[${id}]%c returned:`,
      "color:gray",
      "color:pink",
      maskSensitiveData(result),
    );
  } else if ((result as Result<any>).success) {
    console.log(
      `%c[${id}]%c success:`,
      "color:gray",
      "color:green",
      // @ts-ignore: generics
      maskSensitiveData(result.data),
    );
  } else {
    console.log(
      `%c[${id}]%c failed:`,
      "color:gray",
      "color:red",
      // @ts-ignore: generics
      result.reason,
    );
  }

  return result;
}
export function test(id: string, value: Result<any>) {
  if (value.success) {
    console.log(`%c{${id}}%c success`, "color:yellow", "color:green");
    return true;
  }
  console.log(
    `%c{${id}}%c failed: ${value.reason}`,
    "color:yellow",
    "color:darkred",
  );
  return false;
}
