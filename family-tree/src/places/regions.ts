/**
 * Regions and states as records name them, including ones that no longer exist.
 *
 * Coordinates are the rough middle of the region. They are used only when a record names nothing
 * more exact, and the map marks such pins as approximate. `in` lists the modern countries the
 * region now lies in, most likely first, so "Strakonitz, Böhmen" finds Strakonice in Czechia.
 */
export interface Region {
  names: string;
  in: string[];
  /** The index's own name for this region, when it covers the same ground. */
  admin?: string;
  at?: [lat: number, lon: number];
  /** For islands and other small areas: anywhere farther than this from the middle isn't in it. */
  km?: number;
}

const r = (names: string, countries: string, lat?: number, lon?: number, admin?: string): Region => ({
  names, in: countries.split(' '), ...(lat !== undefined && lon !== undefined && { at: [lat, lon] as [number, number] }), ...(admin && { admin }),
});

const small = (names: string, country: string, lat: number, lon: number, km: number): Region => ({ names, in: [country], at: [lat, lon], km });

export const REGIONS: Region[] = [
  // Islands and peninsulas that records name between the parish and the country
  small("Île d'Orléans|Isle of Orleans|Île-d'Orléans", 'CA', 46.92, -70.97, 25), small('Cape Breton|Cape Breton Island', 'CA', 46.2, -60.7, 110),
  small('Gaspésie|Gaspé Peninsula', 'CA', 48.6, -65.8, 170), small('São Miguel|Sao Miguel|São Miguel Island', 'PT', 37.79, -25.48, 45),
  small('Terceira|Ilha Terceira', 'PT', 38.72, -27.21, 25), small('Faial|Fayal|Ilha do Faial', 'PT', 38.58, -28.7, 18), small('Pico|Ilha do Pico', 'PT', 38.47, -28.3, 35),
  small('Isle of Skye|Skye', 'GB', 57.3, -6.3, 55), small('Isle of Lewis|Lewis', 'GB', 58.2, -6.6, 50), small('Anglesey|Ynys Môn', 'GB', 53.28, -4.35, 30),
  small('Orkney|Orkney Islands', 'GB', 59.0, -3.0, 60), small('Shetland|Shetland Islands', 'GB', 60.4, -1.25, 80),
  small('Bornholm', 'DK', 55.13, 14.92, 30), small('Gotland', 'SE', 57.5, 18.5, 80), small('Öland', 'SE', 56.7, 16.7, 80), small('Åland|Aland|Ahvenanmaa', 'FI', 60.2, 20.0, 70),

  // Habsburg lands
  r('Bohemia|Böhmen|Boehmen|Čechy|Bohemia Austria', 'CZ', 49.9, 14.5),
  r('Moravia|Mähren|Maehren|Morava', 'CZ', 49.3, 16.9),
  r('Silesia|Schlesien|Śląsk|Slezsko', 'PL CZ DE', 50.9, 17.3),
  r('Austria-Hungary|Austro-Hungarian Empire|Austrian Empire|Oesterreich-Ungarn|Österreich-Ungarn', 'AT CZ HU SK PL UA SI HR RO RS IT BA'),
  r('Austria|Österreich|Oesterreich', 'AT CZ PL UA SI IT HR', 47.6, 14.1),
  r('Lower Austria|Niederösterreich', 'AT', 48.2, 15.7), r('Upper Austria|Oberösterreich', 'AT', 48.1, 14.0),
  r('Styria|Steiermark', 'AT SI', 47.2, 15.2), r('Carinthia|Kärnten', 'AT', 46.75, 13.9),
  r('Carniola|Krain', 'SI', 46.0, 14.6), r('Tyrol|Tirol|Tirolo', 'AT IT', 47.0, 11.4), r('Burgenland', 'AT', 47.5, 16.4),
  r('Galicia|Galizien|Galicja|Halychyna', 'PL UA', 49.6, 23.0), r('Bukovina|Bukowina|Bucovina', 'UA RO', 48.0, 25.7),
  r('Hungary|Magyarország|Ungarn|Kingdom of Hungary', 'HU SK RO RS HR UA AT SI', 47.2, 19.4),
  r('Slovakia|Slovensko|Upper Hungary', 'SK', 48.7, 19.5),
  r('Transylvania|Siebenbürgen|Erdély|Ardeal', 'RO', 46.3, 24.5), r('Banat', 'RO RS HU', 45.5, 21.3),
  r('Batschka|Bácska|Bačka|Backa', 'RS HU', 45.8, 19.4), r('Ruthenia|Carpathian Ruthenia|Carpatho-Ukraine', 'UA', 48.4, 23.0),
  r('Slavonia|Slavonija', 'HR', 45.4, 18.0), r('Dalmatia|Dalmacija', 'HR', 43.5, 16.4),
  r('Czechoslovakia|Československo|Tschechoslowakei', 'CZ SK UA', 49.4, 17.0),
  r('Czech Republic|Czechia|Česko|Tschechien', 'CZ', 49.8, 15.5), r('Yugoslavia|Jugoslavija', 'RS HR SI BA MK ME XK'),
  // German lands
  r('Germany|Deutschland|German Empire|Deutsches Reich|Germania', 'DE PL FR DK LT RU CZ', 51.1, 10.4),
  r('Prussia|Preußen|Preussen|Kingdom of Prussia', 'DE PL RU LT', 52.5, 13.4),
  r('East Prussia|Ostpreußen|Ostpreussen', 'PL RU LT', 54.2, 21.0), r('West Prussia|Westpreußen|Westpreussen', 'PL', 53.9, 18.4),
  r('Pomerania|Pommern|Pomorze', 'PL DE', 54.0, 15.8), r('Posen|Province of Posen|Provinz Posen', 'PL', 52.4, 17.2),
  r('Brandenburg', 'DE PL', 52.4, 13.5), r('Bavaria|Bayern', 'DE', 48.9, 11.5, 'Bavaria'),
  r('Palatinate|Pfalz|Rheinpfalz', 'DE', 49.4, 7.9), r('Baden|Grand Duchy of Baden', 'DE', 48.4, 8.2, 'Baden-Wurttemberg'),
  r('Württemberg|Wuerttemberg|Wurttemberg', 'DE', 48.6, 9.4, 'Baden-Wurttemberg'), r('Hesse|Hessen|Hesse-Darmstadt|Hesse-Cassel|Hessen-Nassau', 'DE', 50.6, 9.0, 'Hesse'),
  r('Saxony|Sachsen', 'DE', 51.0, 13.3, 'Saxony'), r('Thuringia|Thüringen', 'DE', 50.9, 11.0, 'Thuringia'),
  r('Kingdom of Hanover|Königreich Hannover|Lower Saxony|Niedersachsen', 'DE', 52.6, 9.5, 'Lower Saxony'),
  r('Mecklenburg|Mecklenburg-Schwerin|Mecklenburg-Strelitz', 'DE', 53.7, 12.0, 'Mecklenburg-Vorpommern'),
  r('Schleswig-Holstein', 'DE DK', 54.2, 9.7, 'Schleswig-Holstein'), r('Holstein', 'DE', 54.0, 9.9, 'Schleswig-Holstein'), r('Schleswig|Slesvig', 'DE DK', 54.6, 9.3),
  r('Westphalia|Westfalen', 'DE', 51.8, 8.1, 'North Rhine-Westphalia'), r('Rhineland|Rheinland|Rhine Province|Rheinprovinz', 'DE', 50.7, 6.9),
  r('Alsace|Elsass|Elsaß', 'FR', 48.3, 7.4), r('Lorraine|Lothringen', 'FR', 48.9, 6.5), r('Alsace-Lorraine|Elsass-Lothringen', 'FR', 48.6, 7.0),
  // Russian lands
  r('Russia|Russian Empire|Rossiya|Russland|Rußland', 'RU PL UA LT LV EE FI BY MD GE'),
  r('Congress Poland|Russian Poland|Russisch Polen', 'PL LT', 52.1, 20.9), r('Poland|Polska|Polen', 'PL UA BY LT', 52.1, 19.4),
  r('Soviet Union|USSR|U.S.S.R.', 'RU UA BY LT LV EE MD GE AM AZ KZ UZ'), r('Volhynia|Wolhynien|Wołyń', 'UA PL', 50.8, 26.0),
  r('Livonia|Livland', 'LV EE', 57.5, 25.5), r('Courland|Kurland', 'LV', 56.8, 22.5), r('Bessarabia|Bessarabien', 'MD UA', 46.9, 28.8),
  // Nordic countries
  r('Ostrobothnia|Österbotten|Pohjanmaa', 'FI', 63.1, 22.5), r('Karelia|Karjala', 'FI RU', 61.5, 30.0), r('Savonia|Savo|Savolax', 'FI', 62.2, 27.5),
  r('Tavastia|Häme|Tavastland', 'FI', 61.1, 24.5), r('Uusimaa|Nyland', 'FI', 60.4, 24.9), r('Satakunta', 'FI', 61.4, 22.2),
  r('Finland|Suomi|Grand Duchy of Finland', 'FI RU', 62.9, 26.1),
  r('Skåne|Scania', 'SE', 55.9, 13.6), r('Småland|Smaland', 'SE', 57.1, 14.9), r('Dalarna|Kopparberg', 'SE', 60.7, 14.6),
  r('Värmland|Varmland', 'SE', 59.8, 13.2), r('Västergötland|Vastergotland', 'SE', 58.2, 13.0), r('Östergötland|Ostergotland', 'SE', 58.4, 15.5),
  r('Jämtland|Jamtland', 'SE', 63.2, 14.5), r('Hälsingland|Halsingland', 'SE', 61.6, 16.5), r('Halland', 'SE', 56.9, 12.9),
  r('Telemark', 'NO', 59.4, 8.7), r('Hedmark', 'NO', 61.4, 11.6), r('Oppland', 'NO', 61.5, 9.2), r('Gudbrandsdal', 'NO', 61.6, 9.8),
  r('Hordaland', 'NO', 60.3, 6.2), r('Hardanger', 'NO', 60.3, 6.7), r('Sogn|Sogn og Fjordane', 'NO', 61.1, 7.0), r('Rogaland', 'NO', 59.0, 6.3),
  r('Jutland|Jylland', 'DK', 56.2, 9.3), r('Zealand|Sjælland|Sjaelland', 'DK', 55.5, 11.8), r('Funen|Fyn', 'DK', 55.3, 10.4),
  // Britain and Ireland
  r('England', 'GB', 52.6, -1.5, 'England'), r('Scotland', 'GB', 56.6, -4.0, 'Scotland'), r('Wales|Cymru', 'GB', 52.3, -3.7, 'Wales'),
  r('Northern Ireland', 'GB', 54.6, -6.7, 'Northern Ireland'), r('Ireland|Éire|Irish Free State', 'IE GB', 53.2, -7.9),
  r('Ulster', 'GB IE', 54.6, -6.9), r('Munster', 'IE', 52.3, -8.7), r('Leinster', 'IE', 53.2, -7.2), r('Connacht|Connaught', 'IE', 53.7, -8.9),
  r('Great Britain|United Kingdom|UK|U.K.|Britain', 'GB IE'),
  // Elsewhere
  r('Holland', 'NL', 52.2, 5.3), r('Kingdom of Sardinia|Piedmont|Piemonte', 'IT', 45.0, 7.9), r('Kingdom of the Two Sicilies', 'IT', 40.0, 15.8),
  r('Persia', 'IR', 32.4, 53.7), r('Ottoman Empire', 'TR SY LB GR BG RS MK AL'), r('Ceylon', 'LK', 7.9, 80.8), r('Siam', 'TH', 15.1, 101.0),
  r('Québec|Quebec|Province of Quebec|Lower Canada|Bas-Canada|Canada East|New France|Nouvelle-France', 'CA', 46.8, -71.9, 'Quebec'),
  r('Ontario|Upper Canada|Canada West', 'CA', 44.2, -79.8, 'Ontario'), r('Acadia|Acadie', 'CA', 45.0, -64.5),
  r('Nova Scotia', 'CA', 45.0, -63.2, 'Nova Scotia'), r('New Brunswick', 'CA', 46.5, -66.2, 'New Brunswick'), r('Prince Edward Island', 'CA', 46.4, -63.2, 'Prince Edward Island'),
  r('Newfoundland|Newfoundland and Labrador', 'CA', 48.6, -55.9, 'Newfoundland and Labrador'), r('Manitoba', 'CA', 50.0, -98.0, 'Manitoba'),
  r('Saskatchewan', 'CA', 51.8, -106.0, 'Saskatchewan'), r('Alberta', 'CA', 52.6, -113.6, 'Alberta'), r('British Columbia', 'CA', 50.5, -121.5, 'British Columbia'),
  r('Dakota Territory|Dakota', 'US', 46.0, -99.5), r('Indian Territory', 'US', 35.2, -95.5),
  r('USA|United States|United States of America|U.S.A.|U.S.|US|America|Vereinigte Staaten|Amerika', 'US', 39.8, -98.6),
];

const STATE_LIST = `AL Alabama Ala|AK Alaska|AZ Arizona Ariz|AR Arkansas Ark|CA California Calif Cal|CO Colorado Colo|CT Connecticut Conn|DE Delaware Del|DC District_of_Columbia D.C.|FL Florida Fla|GA Georgia|HI Hawaii|ID Idaho Ida|IL Illinois Ill|IN Indiana Ind|IA Iowa Ia|KS Kansas Kans Kan|KY Kentucky Ky|LA Louisiana La|ME Maine|MD Maryland Md|MA Massachusetts Mass|MI Michigan Mich|MN Minnesota Minn|MS Mississippi Miss|MO Missouri Mo|MT Montana Mont|NE Nebraska Neb Nebr|NV Nevada Nev|NH New_Hampshire N.H.|NJ New_Jersey N.J.|NM New_Mexico N.M. N.Mex|NY New_York N.Y.|NC North_Carolina N.C.|ND North_Dakota N.D. N.Dak|OH Ohio|OK Oklahoma Okla|OR Oregon Ore Oreg|PA Pennsylvania Penn Penna Pa|RI Rhode_Island R.I.|SC South_Carolina S.C.|SD South_Dakota S.D. S.Dak|TN Tennessee Tenn|TX Texas Tex|UT Utah|VT Vermont Vt|VA Virginia Va|WA Washington Wash|WV West_Virginia W.Va|WI Wisconsin Wis Wisc|WY Wyoming Wyo|PR Puerto_Rico`;

/** US states by code, full name and the abbreviations used in old records. */
export const STATES: { code: string; name: string; aliases: string[] }[] = STATE_LIST.split('|').map((line) => {
  const [code, name, ...aliases] = line.split(' ').map((s) => s.replace(/_/g, ' '));
  return { code, name, aliases };
});
export const STATE_NAME = new Map(STATES.map((s) => [s.code, s.name]));
