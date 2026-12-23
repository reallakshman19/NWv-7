// RBI publishes one bank holiday list per office. Cities use their own office,
// or the one for their state. Tamil Nadu uses its government gazette instead.
const CITY_OFFICES = { Kanpur: 'Kanpur', Nagpur: 'Nagpur', Srinagar: 'Srinagar', Kochi: 'Kochi' };
const STATE_OFFICES = {
  Maharashtra: 'Mumbai', 'Delhi NCR': 'New Delhi', Karnataka: 'Bengaluru', Telangana: 'Hyderabad', 'West Bengal': 'Kolkata',
  Gujarat: 'Ahmedabad', Rajasthan: 'Jaipur', 'Uttar Pradesh': 'Lucknow', 'Madhya Pradesh': 'Bhopal', 'Andhra Pradesh': 'Vijayawada',
  Bihar: 'Patna', Punjab: 'Chandigarh', Haryana: 'Chandigarh', Chandigarh: 'Chandigarh', 'Jammu and Kashmir': 'Jammu', Jharkhand: 'Ranchi',
  Chhattisgarh: 'Raipur', Assam: 'Guwahati', Kerala: 'Thiruvananthapuram', Goa: 'Panaji', Odisha: 'Bhubaneswar', 'Himachal Pradesh': 'Shimla',
  Uttarakhand: 'Dehradun', Sikkim: 'Gangtok', Meghalaya: 'Shillong', Manipur: 'Imphal', Mizoram: 'Aizawl', Nagaland: 'Kohima',
  Tripura: 'Agartala', 'Arunachal Pradesh': 'Itanagar',
};

/** Nagpur, Kochi and two others have a list of their own beside their state's. */
export const hasOwnOffice = place => place?.kind === 'city' && Object.hasOwn(CITY_OFFICES, place.name);

/** The RBI office of a place from findPlace(), or null. */
export function holidayOffice(place) {
  if (!place) return null;
  return hasOwnOffice(place) ? CITY_OFFICES[place.name] : STATE_OFFICES[place.state] || null;
}
