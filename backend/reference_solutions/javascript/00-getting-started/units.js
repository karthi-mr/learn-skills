// Unit conversions.

export function celsiusToFahrenheit(c) {
  return Math.round((c * 9 / 5 + 32) * 10) / 10;
}

export function kmToMiles(km) {
  return Math.round((km / 1.609344) * 100) / 100;
}
