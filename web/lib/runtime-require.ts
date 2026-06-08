export function runtimeRequire(modulePath: string) {
  const req = eval('require') as NodeRequire
  return req(modulePath)
}
