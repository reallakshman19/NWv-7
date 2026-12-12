// The typed state already represents the negative outcome in such states.
// Surface lexical negation must not turn an equivalent outcome into a new fact.
// Keep negation for other states, especially explicitly denied assertions.
export function canonicalPropositionKey(key){
 const fields=JSON.parse(key);
 if(fields[2]!=='role-action'&&/(?:^|-)not(?:-|$)/u.test(String(fields[1]||'')))fields[5]='negative outcome encoded by state';
 return JSON.stringify(fields);
}
