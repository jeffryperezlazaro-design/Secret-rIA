import { useEffect, useState } from 'react';

/**
 * Rellotge en temps real que actualitza cada segon per als comptes enrere
 * i els indicadors "Passat / En curs / Proper".
 */
export function useClock(): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return now;
}
