import { defineTool } from '@deepseek-ai/dsh-tools';
import { callTuniuMcp } from '../utils.js';
export const tuniuHotelTool = defineTool({
    name: 'search_hotels_realtime',
    description: '途牛实时酒店报价',
    parameters: {
        cityName: { type: 'string', required: true, description: '城市' },
        checkin: { type: 'string', required: true, description: '入住 YYYY-MM-DD' },
        checkout: { type: 'string', required: true, description: '离店 YYYY-MM-DD' }
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args) { return JSON.stringify(await callTuniuMcp('hotel', 'tuniuHotelSearch', args)); }
});
export const tuniuFlightTool = defineTool({
    name: 'search_flights_realtime',
    description: '途牛实时国内机票',
    parameters: {
        departureCityName: { type: 'string', required: true, description: '出发地' },
        arrivalCityName: { type: 'string', required: true, description: '目的地' },
        departureDate: { type: 'string', required: true, description: '日期 YYYY-MM-DD' }
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args) { return JSON.stringify(await callTuniuMcp('flight', 'searchLowestPriceFlight', args)); }
});
export const tuniuTicketTool = defineTool({
    name: 'search_tickets_realtime',
    description: '途牛实时门票起价',
    parameters: {
        scenic_name: { type: 'string', required: true, description: '景点名称' },
        depart_date: { type: 'string', description: '日期 YYYY-MM-DD' }
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args) { return JSON.stringify(await callTuniuMcp('ticket', 'query_cheapest_tickets', args)); }
});
export const tuniuTrainTool = defineTool({
    name: 'search_trains_realtime',
    description: '途牛实时火车票',
    parameters: {
        departureCityName: { type: 'string', required: true, description: '出发地' },
        arrivalCityName: { type: 'string', required: true, description: '目的地' },
        departureDate: { type: 'string', required: true, description: '日期 YYYY-MM-DD' }
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args) { return JSON.stringify(await callTuniuMcp('train', 'searchLowestPriceTrain', args)); }
});
