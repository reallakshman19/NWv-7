// Model transport success alone does not certify forecast coverage. Check
// actual fields used by the current and hourly consensus. Advisory only.
export function modelPayloadReceipt(data){
  const current=Number.isFinite(data?.current?.temperature_2m);
  const times=data?.hourly?.time;
  const temps=data?.hourly?.temperature_2m;
  const hourly=Array.isArray(times)&&times.length>0&&Array.isArray(temps)&&temps.some(Number.isFinite);
  const usable=current||hourly;
  return {outcome:current&&hourly?'success':usable?'partial':'failed',usable,
    coverage:current&&hourly?'full':usable?'partial':'none',
    reasonCodes:current&&hourly?[]:usable?['DATA-06']:['DATA-03']};
}
