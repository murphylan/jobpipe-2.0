// Deliberately narrow: obvious credential material, not a general secret detector.
export function containsSecretMaterial(value: string): boolean {
  return /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/.test(value)
    || /(?:password|passwd|api[_-]?key|access[_-]?token|refresh[_-]?token|session[_-]?cookie|verification[_-]?code|验证码|密码)["']?\s*[=:]\s*["']?[^\s"',}]{4,}/i.test(value)
    || /(?:[?&](?:token|access_token|code|password|secret|signature)=|\bBearer\s+)[^\s&#"']{6,}/i.test(value);
}
