export type HuaweiLoginIssue = 'none' | 'invalid-credentials' | 'already-logged-in' | 'locked' | 'unknown-error';

export interface HuaweiLoginClassification {
  issue: HuaweiLoginIssue;
  message: string;
}

/**
 * Classify Huawei portal banners so lockouts and concurrent-admin sessions get
 * clear remediation instead of a generic selector timeout.
 */
export function classifyHuaweiLoginBody(body: string): HuaweiLoginClassification {
  const text = body.toLowerCase();
  if (/locked|lockout|too many (attempts|failures)|try again later|暂时锁定|锁定|请稍后再试|account.*blocked/.test(text)) {
    return {
      issue: 'locked',
      message:
        'The Huawei account is temporarily locked after repeated attempts. Wait 5–15 minutes, then retry with the password on the router label. Do not keep retrying.',
    };
  }
  if (/already logged in|already login|someone (else )?is logged|another (user|session)|用户已登录|已在其他地方登录|其他用户已登录/.test(text)) {
    return {
      issue: 'already-logged-in',
      message:
        'Another admin session is already logged in (or a previous browser session is still open). Close the other Huawei admin tab, wait 2–5 minutes for the ONT session to expire, then retry.',
    };
  }
  if (/invalid|incorrect|wrong password|authentication failed|用户名或密码错误|密码错误|auth.*failed/.test(text)) {
    return {
      issue: 'invalid-credentials',
      message:
        'The Huawei ONT rejected the username/password. Check the account/password on the router label and avoid repeated attempts that can trigger a lockout.',
    };
  }
  if (/error|failed|登录失败/.test(text) && text.length < 800) {
    return { issue: 'unknown-error', message: 'The Huawei portal reported a login error. Open the admin page manually to inspect the banner.' };
  }
  return { issue: 'none', message: 'Login accepted; no Huawei error banner detected.' };
}
