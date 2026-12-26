// The cities offered under Preferred locations. Built in, so what the person
// types goes nowhere. Only the city name is saved; region and country are for
// reading. Every other spelling here must also be in server/parakh/tools/places.py,
// which a test checks. Add rows as needed.

// "Name|Region|Country|Other spellings", the last two parts optional.
const ROWS = `
Bengaluru|Karnataka|India|Bangalore
Mumbai|Maharashtra|India|Bombay
Pune|Maharashtra|India|Poona
Nagpur|Maharashtra|India
Nashik|Maharashtra|India
Thane|Maharashtra|India
Navi Mumbai|Maharashtra|India
Hyderabad|Telangana|India
Chennai|Tamil Nadu|India|Madras
Coimbatore|Tamil Nadu|India
Madurai|Tamil Nadu|India
Gurugram|Haryana|India|Gurgaon
Faridabad|Haryana|India
New Delhi|Delhi|India|Delhi
Noida|Uttar Pradesh|India
Greater Noida|Uttar Pradesh|India
Ghaziabad|Uttar Pradesh|India
Lucknow|Uttar Pradesh|India
Kanpur|Uttar Pradesh|India
Varanasi|Uttar Pradesh|India|Benares
Prayagraj|Uttar Pradesh|India|Allahabad
Kolkata|West Bengal|India|Calcutta
Ahmedabad|Gujarat|India
Gandhinagar|Gujarat|India
Surat|Gujarat|India
Vadodara|Gujarat|India|Baroda
Rajkot|Gujarat|India
Jaipur|Rajasthan|India
Udaipur|Rajasthan|India
Jodhpur|Rajasthan|India
Chandigarh|Chandigarh|India
Mohali|Punjab|India
Ludhiana|Punjab|India
Amritsar|Punjab|India
Indore|Madhya Pradesh|India
Bhopal|Madhya Pradesh|India
Raipur|Chhattisgarh|India
Patna|Bihar|India
Ranchi|Jharkhand|India
Bhubaneswar|Odisha|India
Guwahati|Assam|India
Dehradun|Uttarakhand|India
Kochi|Kerala|India|Cochin
Thiruvananthapuram|Kerala|India|Trivandrum
Kozhikode|Kerala|India|Calicut
Mysuru|Karnataka|India|Mysore
Mangaluru|Karnataka|India|Mangalore
Visakhapatnam|Andhra Pradesh|India|Vizag
Vijayawada|Andhra Pradesh|India
Panaji|Goa|India|Panjim
Puducherry|Puducherry|India|Pondicherry
Dubai||United Arab Emirates
Abu Dhabi||United Arab Emirates
Doha||Qatar
Riyadh||Saudi Arabia
Singapore||Singapore
Kuala Lumpur||Malaysia
Bangkok||Thailand
Jakarta||Indonesia
Manila||Philippines
Hong Kong||China
Shanghai||China
Tokyo||Japan
Seoul||South Korea
Sydney|New South Wales|Australia
Melbourne|Victoria|Australia
Auckland||New Zealand
London|England|United Kingdom
Manchester|England|United Kingdom
Edinburgh|Scotland|United Kingdom
Dublin||Ireland
Berlin||Germany
Munich|Bavaria|Germany
Frankfurt|Hesse|Germany
Amsterdam||Netherlands
Paris||France
Zurich||Switzerland
Stockholm||Sweden
Copenhagen||Denmark
Warsaw||Poland
Prague||Czechia
Madrid||Spain
Barcelona||Spain
Lisbon||Portugal
Milan||Italy
New York|New York|United States
San Francisco|California|United States
San Jose|California|United States
Los Angeles|California|United States
Seattle|Washington|United States
Austin|Texas|United States
Dallas|Texas|United States
Boston|Massachusetts|United States
Chicago|Illinois|United States
Atlanta|Georgia|United States
Toronto|Ontario|Canada
Vancouver|British Columbia|Canada
Montreal|Quebec|Canada
Banff|Alberta|Canada
`;

export const CITIES = Object.freeze(
  ROWS.trim()
    .split("\n")
    .map((row) => {
      const [name, region, country, also] = row.split("|");
      return Object.freeze({ name, region, country, also: also ? also.split(",") : [] });
    }),
);

const names = (city) => [city.name, ...city.also].map((name) => name.toLowerCase());
const find = (text) => {
  const wanted = String(text).trim().toLowerCase();
  return CITIES.find((city) => names(city).includes(wanted));
};

// The listed name for any of its spellings. A place that is not listed is kept as typed.
export const canonicalPlace = (text) => find(text)?.name ?? String(text).trim();

const where = ({ region, country }) => [region, country].filter(Boolean).join(", ");

// "Gurugram, Haryana, India", or the text itself for a place that is not listed.
export function placeLabel(text) {
  const city = find(text);
  return city ? `${city.name}, ${where(city)}` : text;
}

// The line under a suggestion.
export const placeDetail = (city) => [where(city), ...city.also.map((name) => `also ${name}`)].join(" · ");

// Cities whose name, or another spelling, starts with what was typed (or has a
// word that does). One already chosen is left out.
export function suggestCities(text, chosen = [], limit = 6) {
  const typed = String(text).trim().toLowerCase();
  if (!typed) return [];
  const taken = new Set(chosen.map((place) => canonicalPlace(place)));
  const rank = (city) => {
    const all = names(city);
    if (all.includes(typed)) return 0;
    if (all.some((name) => name.startsWith(typed))) return 1;
    return all.some((name) => name.includes(` ${typed}`)) ? 2 : 3;
  };
  return CITIES.filter((city) => !taken.has(city.name) && rank(city) < 3)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, limit);
}
