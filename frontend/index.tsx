import { callable, definePlugin, Field } from '@steambrew/client';
import { watchDesktop } from './desktop';
import { watchAlerts } from './alerts';
import { reply } from '../webkit/reply';
import { watchFamily } from './family';

const { useEffect, useState } = window.SP_REACT;
const getRates = callable<[], string>('getRates');

const Settings = () => {
	const [text, setText] = useState('...');
	useEffect(() => {
		getRates()
			.then((raw) => {
				const data = reply(raw);
				if (!data?.rates) return setText('تعذر جلب سعر الصرف، تأكد من الإنترنت');
				const { at, rates } = data;
				setText(`100 ₹ = ${(100 / rates.INR).toFixed(2)} ر.س  (${new Date(at * 1000).toLocaleString()})`);
			})
			.catch(() => setText('تعذر جلب سعر الصرف'));
	}, []);
	return <Field label="سعر الصرف" description={`${text} — Rates By Exchange Rate API (exchangerate-api.com)`} />;
};

export default definePlugin(() => {
	watchFamily();
    watchDesktop();
	watchAlerts();
	return {
		title: 'SAR Price + Family',
		icon: window.SP_REACT.createElement('span', null, '﷼'),
		content: <Settings />,
	};
});
