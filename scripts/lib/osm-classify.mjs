// Explicit OSM tag -> Thovva category mapping. Several OSM tags may map to one category.
// Anything not listed is NOT imported, but is counted in the skipped log so the mapping can be extended.
import { isTelugu } from "./normalize.mjs";

const AMENITY = {
  hospital: "hospital", clinic: "clinic", doctors: "clinic", dentist: "dentist", pharmacy: "pharmacy", veterinary: "vet",
  restaurant: "restaurant", fast_food: "restaurant", food_court: "restaurant", cafe: "cafe", bar: "bar", pub: "bar", ice_cream: "icecream",
  school: "school", kindergarten: "school", college: "college", university: "college", research_institute: "college", library: "library",
  driving_school: "driving", language_school: "coaching", training: "coaching", music_school: "coaching", dancing_school: "coaching", prep_school: "coaching",
  bus_station: "busstand", fuel: "fuel", car_rental: "rental-vehicle", bicycle_rental: "rental-vehicle", taxi: "taxi", charging_station: "ev-charging", parking: "parking",
  car_wash: "car-service", police: "police", fire_station: "fire-station", townhall: "govt-office", courthouse: "court", post_office: "postoffice",
  bank: "bank", atm: "bank", marketplace: "vegetables", cinema: "cinema", community_centre: "function-hall", events_venue: "function-hall",
  social_facility: "welfare", public_building: "govt-office", internet_cafe: "courier", post_box: null,
};
const SHOP = {
  supermarket: "supermarket", mall: "mall", department_store: "mall", convenience: "kirana", general: "general", greengrocer: "vegetables", farm: "vegetables",
  seafood: "fish", dairy: "dairy", milk: "dairy", stationery: "general", books: "general", gift: "general", variety_store: "general", copyshop: "courier", printing: "courier",
  clothes: "clothes", boutique: "clothes", fashion: "clothes", bag: "clothes", baby_goods: "clothes", fabric: "handloom", textile: "handloom", shoes: "footwear",
  tailor: "tailor", mobile_phone: "mobile", telecommunication: "mobile", electronics: "electronics", computer: "electronics", appliance: "electronics", hifi: "electronics", electrical: "electronics",
  jewelry: "jewellery", jewellery: "jewellery", bakery: "bakery", pastry: "bakery", confectionery: "sweets", sweets: "sweets", alcohol: "wineshop", wine: "wineshop",
  optician: "optical", hairdresser: "barber", barber: "barber", beauty: "barber", cosmetics: "barber", car_repair: "car-service", motorcycle_repair: "bike-repair", car: "showroom", motorcycle: "showroom",
  tyres: "tyres", car_parts: "car-service", motorcycle_parts: "bike-repair", battery: "battery", hardware: "hardware", doityourself: "hardware", paint: "hardware", trade: "hardware",
  building_materials: "hardware", furniture: "furniture", interior: "furniture", bed: "furniture", rental: "tent-sound", party: "tent-sound", ticket: "busstand", travel_agency: "travel-agency",
  chemist: "pharmacy", medical_supply: "pharmacy", pet: "general", greengrocer_: "vegetables", frozen_food: "kirana", beverages: "kirana", tea: "teastall", coffee: "cafe", kiosk: "kirana", mobile_phone_accessories: "mobile",
  photo: "courier", photo_studio: "courier", frame: "general", florist: "general", watches: "jewellery", gold: "jewellery", agricultural_supplies: "hardware", agrarian: "hardware",
  poultry: "chicken", butcher: "mutton", spices: "kirana", dry_cleaning: "repair", laundry: "repair", locksmith: "repair", musical_instrument: "general", sports: "general", toys: "general",
  newsagent: "general", houseware: "general", kitchen: "general", lighting: "electronics", computer_repair: "repair", shoe_repair: "repair", tailor_: "tailor",
};
const OFFICE = {
  lawyer: "legal", notary: "legal", accountant: "ca", tax_advisor: "ca", estate_agent: "realestate", insurance: "insurance", financial: "finance", financial_advisor: "finance",
  travel_agent: "travel-agency", consulting: "consultancy", company: "consultancy", it: "consultancy", educational_institution: "coaching", ngo: "welfare", association: "welfare",
  courier: "courier", logistics: "courier", telecommunication: "isp", moving_company: "courier", employment_agency: "consultancy", architect: "consultancy",
};
const HEALTHCARE = { hospital: "hospital", clinic: "clinic", doctor: "clinic", dentist: "dentist", laboratory: "diagnostics", diagnostic: "diagnostics", pharmacy: "pharmacy", optometrist: "optical", veterinary: "vet", centre: "clinic", physiotherapy: "clinic", blood_donation: "diagnostics", blood_bank: "diagnostics" };
const CRAFT = { tailor: "tailor", weaver: "handloom", electrician: "repair", plumber: "repair", carpenter: "repair", welder: "repair", hvac: "repair", shoemaker: "repair", photographer: "courier", printer: "courier", mechanic: "repair", locksmith: "repair", electronics_repair: "repair" };
const LEISURE = { park: "park", garden: "park", playground: "playground", pitch: "playground", fitness_centre: "gym", sports_centre: "gym", gym: "gym", stadium: "playground" };
const TOURISM = { hotel: "lodge", guest_house: "lodge", motel: "lodge", hostel: "lodge", apartment: "lodge" };
const BUILDING = { temple: "temple", church: "church", cathedral: "church", mosque: "mosque", school: "school", kindergarten: "school", college: "college", university: "college", hospital: "hospital", train_station: "railway", civic: "govt-office", government: "govt-office", hotel: "lodge" };

const test = (t, re) => re.test(`${t.name || ""} ${t["name:en"] || ""} ${t.brand || ""} ${t.operator || ""}`);

function governmentKind(t) {
  const n = `${t.name || ""} ${t["name:en"] || ""} ${t.operator || ""}`.toLowerCase();
  if (/mro|mandal|tahsil|tahasil|revenue|rdo|vro|vra|sub[- ]?registrar|registration/.test(n)) return "revenue";
  if (/collector|district/.test(n)) return "collectorate";
  if (/electric|transco|tgnpdcl|tsnpdcl|discom|power|vidyut|substation/.test(n)) return "electricity";
  if (/welfare|bc |sc |st |minorit|backward/.test(n)) return "welfare";
  if (/municipal|panchayat|ward/.test(n)) return "municipal";
  if (/police|station house/.test(n)) return "police";
  if (/court/.test(n)) return "court";
  if (/ration|fair price|pds/.test(n)) return "ration";
  return "govt-office";
}

function guessNamedShopYes(t) {
  if (test(t, /sweet|mithai|laddu|hot ?chips/i)) return "sweets";
  if (test(t, /baker|cake|pastry/i)) return "bakery";
  if (test(t, /tiffin|idli|dosa|breakfast/i)) return "tiffin";
  if (test(t, /hotel|restaurant|biryani|meals|fast ?food/i)) return "restaurant";
  if (test(t, /tea|chai/i)) return "teastall";
  if (test(t, /medical|pharma|chemist|drug/i)) return "pharmacy";
  if (test(t, /optic|eye/i)) return "optical";
  if (test(t, /saree|cloth|garment|dress|fashion|textile|boutique|handloom|bag/i)) return "clothes";
  if (test(t, /shoe|footwear|chappal/i)) return "footwear";
  if (test(t, /mobile|cell|phone|recharge/i)) return "mobile";
  if (test(t, /gold|silver|jewel/i)) return "jewellery";
  if (test(t, /hard ?ware|paint|cement|plywood|sanitary|steel/i)) return "hardware";
  if (test(t, /furnitur|sofa|mattress/i)) return "furniture";
  if (test(t, /electric|electronic|computer|laptop/i)) return "electronics";
  if (test(t, /kirana|provision|super ?market|mart|grocery/i)) return "kirana";
  if (test(t, /chicken|poultry|broiler/i)) return "chicken";
  if (test(t, /mutton|meat/i)) return "mutton";
  if (test(t, /salon|barber|parlour|beauty/i)) return "barber";
  if (test(t, /photo|studio|xerox|print|digital|flex/i)) return "courier";
  return "general";
}

/** Returns { cat } or { skip: "reason" }. `named` tells whether the object has any name. */
export function classify(t) {
  if (t.amenity === "place_of_worship") { const r = (t.religion || "").toLowerCase(); return { cat: r === "muslim" ? "mosque" : r === "christian" ? "church" : "temple" }; }
  if (t.office === "government" || t.amenity === "townhall" || t.government) return { cat: t.amenity === "townhall" ? "govt-office" : governmentKind(t) };
  if (t.amenity === "police") return { cat: "police" };
  if (t.amenity === "restaurant" || t.amenity === "fast_food") {
    if (test(t, /tiffin|idli|dosa|vada|puri|breakfast/i) || /tiffin|idli|dosa/i.test(t.cuisine || "")) return { cat: "tiffin" };
    if (test(t, /sweet|mithai|bakery/i)) return { cat: "sweets" };
    if (test(t, /juice|shake/i)) return { cat: "juice" };
    if (test(t, /\btea\b|chai|coffee/i)) return { cat: "teastall" };
  }
  if (t.amenity === "cafe" && test(t, /\btea\b|chai/i)) return { cat: "teastall" };
  if (t.amenity === "bar" && test(t, /wine|liquor|wines/i)) return { cat: "wineshop" };
  if (t.shop === "butcher") return { cat: test(t, /chicken|poultry|broiler/i) ? "chicken" : test(t, /fish|prawn/i) ? "fish" : "mutton" };
  if (t.shop === "supermarket" && test(t, /kirana|provision/i)) return { cat: "kirana" };
  if (t.shop === "mobile_phone" && test(t, /recharge|cell/i)) return { cat: "mobile" };
  if (t.shop === "yes" && (t.name || t["name:te"])) return { cat: guessNamedShopYes(t) };
  if (t.office === "telecommunication" || (t.office && test(t, /broadband|fibre|fiber|internet|\bisp\b/i))) return { cat: "isp" };
  if (t.office === "government") return { cat: "govt-office" };
  if (t.office === "yes" || t.office === "company") {
    if (test(t, /ca\b|chartered|accountant|audit/i)) return { cat: "ca" };
    if (test(t, /tswrei|govt|government|department|mandal|office/i)) return { cat: governmentKind(t) };
    if (test(t, /courier|parcel|cargo|delhivery|dtdc|bluedart/i)) return { cat: "courier" };
  }
  if (t.amenity && t.amenity in AMENITY) return AMENITY[t.amenity] ? { cat: AMENITY[t.amenity] } : { skip: `amenity=${t.amenity}` };
  if (t.shop) return SHOP[t.shop] ? { cat: SHOP[t.shop] } : { skip: `shop=${t.shop}` };
  if (t.office) return OFFICE[t.office] ? { cat: OFFICE[t.office] } : { skip: `office=${t.office}` };
  if (t.healthcare) return HEALTHCARE[t.healthcare] ? { cat: HEALTHCARE[t.healthcare] } : { skip: `healthcare=${t.healthcare}` };
  if (t.craft) return CRAFT[t.craft] ? { cat: CRAFT[t.craft] } : { skip: `craft=${t.craft}` };
  if (t.leisure) return LEISURE[t.leisure] ? { cat: LEISURE[t.leisure] } : { skip: `leisure=${t.leisure}` };
  if (t.tourism && TOURISM[t.tourism]) return { cat: TOURISM[t.tourism] };
  if (t.highway === "bus_stop") return { cat: "busstop" };
  if (t.railway === "station" || t.railway === "halt" || t.railway === "stop") return { cat: "railway" };
  if (t.public_transport === "station" && t.bus === "yes") return { cat: "busstand" };
  if (t.public_transport === "station" && t.train === "yes") return { cat: "railway" };
  if (t.building && BUILDING[t.building] && (t.name || t["name:te"])) return { cat: BUILDING[t.building] };
  return { skip: "no_mapped_tag" };
}

/** Landmarks are never shops or services. */
export function isLandmark(t) {
  const service = t.shop || t.office || t.healthcare || t.craft || (t.amenity && t.amenity !== "bus_station" && t.amenity !== "place_of_worship");
  const nm = `${t.name || t["name:te"] || ""}`.trim();
  if (service || !nm || /^(statue|memorial|circle|chowk|junction|landmark)$/i.test(nm)) return false;
  return Boolean(
    t.historic || t.tourism === "attraction" || t.tourism === "museum" || t.tourism === "viewpoint" ||
    (t.tourism === "artwork" && t.artwork_type === "statue") ||
    t.leisure === "stadium" || t.man_made === "tower" || t.man_made === "water_tower" ||
    t.waterway === "dam" || (t.natural === "water" && t.water === "reservoir")
  ) || /chowk|chowrasta|chourasta|circle|junction|statue|vigraham|vigrah|arch\b|gate\b|\btank\b|bund\b|cross ?roads?|center$/i.test(`${t.name || ""} ${t["name:en"] || ""}`);
}

export function namesOf(t) {
  const en = t["name:en"] || (t.name && !isTelugu(t.name) ? t.name : undefined);
  const te = t["name:te"] || (t.name && isTelugu(t.name) ? t.name : undefined);
  const alt = t.alt_name || t.old_name || t.short_name;
  return { en, te: te && te !== en ? te : undefined, alt, any: en || te || alt || t.brand || t.operator };
}

export function contactOf(t) {
  const phone = t.phone || t["contact:phone"] || t.mobile || t["contact:mobile"] || undefined;
  return {
    phone: phone ? phone.split(";")[0].trim() : undefined,
    website: t.website || t["contact:website"] || undefined,
    email: t.email || t["contact:email"] || undefined,
  };
}

export function addressOf(t) {
  const line = [t["addr:housenumber"], t["addr:street"], t["addr:suburb"] || t["addr:neighbourhood"] || t["addr:place"] || t["addr:locality"]].filter(Boolean).join(", ");
  return { address: t["addr:full"] || line || undefined, street: t["addr:street"] || undefined, locality: t["addr:suburb"] || t["addr:neighbourhood"] || t["addr:place"] || t["addr:locality"] || undefined, ward: t["addr:ward"] || t["ward"] || undefined };
}
