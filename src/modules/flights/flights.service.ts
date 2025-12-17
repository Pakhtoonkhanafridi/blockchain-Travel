import { Injectable } from '@nestjs/common';

export type FlightSearchQuery = {
  from: string;
  to: string;
  date: string;
};

export type FlightOffer = {
  airlineCode: string;
  flightNumber: string;
  origin: string;
  destination: string;
  travelDate: string;
  baseFare: string;
  taxes: string;
  currency: string;
};

@Injectable()
export class FlightsService {
  async search(query: FlightSearchQuery): Promise<{ offers: FlightOffer[] }> {
    const currency = 'USDC';

    const offers: FlightOffer[] = [
      {
        airlineCode: 'AI',
        flightNumber: 'AI-203',
        origin: query.from,
        destination: query.to,
        travelDate: query.date,
        baseFare: '120.00',
        taxes: '18.50',
        currency,
      },
      {
        airlineCode: 'BA',
        flightNumber: 'BA-118',
        origin: query.from,
        destination: query.to,
        travelDate: query.date,
        baseFare: '145.00',
        taxes: '22.75',
        currency,
      },
      {
        airlineCode: 'EK',
        flightNumber: 'EK-511',
        origin: query.from,
        destination: query.to,
        travelDate: query.date,
        baseFare: '210.00',
        taxes: '35.00',
        currency,
      },
    ];

    return { offers };
  }
}
