document.querySelector('#connect').addEventListener('click', onStartButtonClick)

const SERVICE = '10a23bb0-4841-46fd-9c7e-c3df5e3ff08b';
const CHARACTERISTIC = '10a23bb1-4841-46fd-9c7e-c3df5e3ff08b';
const BATTERY_SERVICE = 0x180F;
const BATTERY_CHARACTERISTIC = 0x2A19;
const BATTERY_UPDATE_MS = 60_000;
const COMMAND_DELAY_MS = 3000;
const COMMANDS = {
Power: { Sleep: 0x01, Wake: 0x02, Reboot: 0x03 },
Streaming: { Start: 0x04, Stop: 0x05 },
Recording: { Start: 0x06, Stop: 0x07 },
Memory: { Erase: 0x08, Send: 0x09 }
};
const TEXT = {
en: {
	language: 'Language', title: 'OraOne Control Center', connect: 'Connect', commands: 'Commands',
	wakeRecord: 'Wake and record', recordSleep: 'End record and sleep',
	Power: 'Power', Sleep: 'Sleep', Wake: 'Wake', Reboot: 'Reboot',
	Streaming: 'Streaming', Start: 'Start', Stop: 'Stop', Recording: 'Recording',
	Memory: 'Memory', Erase: 'Erase', Send: 'Send', disconnected: 'Disconnected',
	sent: 'Sent: {value}', running: 'Running: {value}', completed: 'Completed: {value}',
	sequenceFailed: '{value} failed: {error}', sendFailed: 'Send failed: {error}',
	unavailable: 'Web Bluetooth is unavailable. Use Bluefy or Chrome over HTTPS.',
	connected: 'Connected to {value}', connectionFailed: 'Connection failed: {error}'
},
fr: {
	language: 'Langue', title: 'Centre de contrôle OraOne', connect: 'Connecter', commands: 'Commandes',
	wakeRecord: 'Réveiller et enregistrer', recordSleep: 'Arrêter et veille',
	Power: 'Alimentation', Sleep: 'Veille', Wake: 'Réveiller', Reboot: 'Redémarrer',
	Streaming: 'Diffusion', Start: 'Démarrer', Stop: 'Arrêter', Recording: 'Enregistrement',
	Memory: 'Mémoire', Erase: 'Effacer', Send: 'Envoyer', disconnected: 'Déconnecté',
	sent: 'Envoyé : {value}', running: 'En cours : {value}', completed: 'Terminé : {value}',
	sequenceFailed: 'Échec de « {value} » : {error}', sendFailed: 'Échec de l’envoi : {error}',
	unavailable: 'Web Bluetooth n’est pas disponible. Utilisez Chrome via HTTPS ou localhost.',
	connected: 'Connecté à {value}', connectionFailed: 'Échec de la connexion : {error}'
}
};

const connectButton = document.querySelector('#connect');
const language = document.querySelector('#language');
const status = document.querySelector('#status');
const commands = document.querySelector('#commands');
const batteryLevel = document.querySelector('#battery-level');
let characteristic;
let batteryCharacteristic;
let batteryTimer;
let lastStatus = ['disconnected', {}];
let device;

function text(key, values = {}) {
return Object.entries(values).reduce((message, [name, value]) =>
	message.replace(`{${name}}`, value), TEXT[language.value][key]);
}

function errorText(error) {
	return error?.message || error?.name || String(error);
}

function showStatus(key, values = {}) {
lastStatus = [key, values];
status.textContent = text(key, values);
}

function translate() {
document.documentElement.lang = language.value;
document.querySelectorAll('[data-i18n]').forEach(element =>
	element.textContent = text(element.dataset.i18n));
	showStatus(...lastStatus);
}

function setConnected(connected, message) {
	showStatus(message.key, message.values);
	document.querySelectorAll('button:not(#connect)').forEach(button => button.disabled = !connected);
}

async function updateBattery() {
	try {
		const level = (await batteryCharacteristic.readValue()).getUint8(0);
		batteryLevel.value = level <= 100 ? level + '%' : '--%';
	} catch {
		batteryLevel.value = '--%';
	}
}

async function send(command, label) {
	await characteristic.writeValueWithResponse(Uint8Array.of(command));
	showStatus('sent', { value: label });
}

async function runSequence(first, second, labelKey) {
	const label = text(labelKey);
	try {
		showStatus('running', { value: label });
		await characteristic.writeValueWithResponse(Uint8Array.of(first));
		await new Promise(resolve => setTimeout(resolve, COMMAND_DELAY_MS));
		await characteristic.writeValueWithResponse(Uint8Array.of(second));
		showStatus('completed', { value: label });
	} catch (error) {
		showStatus('sequenceFailed', { value: label, error: errorText(error) });
	}
}

document.querySelector('#wake-record').onclick = () =>
	runSequence(COMMANDS.Power.Wake, COMMANDS.Recording.Start, 'wakeRecord');
document.querySelector('#record-sleep').onclick = () =>
	runSequence(COMMANDS.Recording.Stop, COMMANDS.Power.Sleep, 'recordSleep');

for (const [group, items] of Object.entries(COMMANDS)) {
	const fieldset = document.createElement('fieldset');
	const legend = document.createElement('legend');
	legend.dataset.i18n = group;
	fieldset.append(legend);
	for (const [label, command] of Object.entries(items)) {
		const button = document.createElement('button');
		button.dataset.i18n = label;
		button.disabled = true;
		button.onclick = async () => {
			try {
				await send(command, `${text(group)} ${text(label)}`);
			} catch (error) {
				showStatus('sendFailed', { error: errorText(error) });
			}
		};
		fieldset.append(button);
	}
	commands.append(fieldset);
}

async function onStartButtonClick() {
	if (!navigator.bluetooth) {
		showStatus('unavailable');
		return;
	}
	
	try {
		if(!device){
            console.log('Requesting Bluetooth Device...');
            console.log('Service UUID:' + SERVICE);
            
            device = await navigator.bluetooth.requestDevice({
                // acceptAllDevices : true
                filters: [{ name: "EPFL" }],
                optionalServices: [SERVICE, BATTERY_SERVICE]
            });
            
            console.log('• Name:             ' + device.name);
            console.log('• Id:               ' + device.id);
            console.log('• Connected:        ' + device.gatt.connected)

			showStatus('completed', { value: "Connect Device" });
        }
			device.addEventListener('gattserverdisconnected', () => {
			characteristic = undefined;
			batteryCharacteristic = undefined;
			clearInterval(batteryTimer);
			updateBattery();
			setConnected(false, { key: 'disconnected' });
		});
		const server = await device.gatt.connect();
		
		const service = await server.getPrimaryService(SERVICE);
		
		characteristic = await service.getCharacteristic(CHARACTERISTIC);
		
		try {
			const batteryService = await server.getPrimaryService(BATTERY_SERVICE);
			batteryCharacteristic = await batteryService.getCharacteristic(BATTERY_CHARACTERISTIC);
		} catch {
			batteryCharacteristic = undefined;
		}
		
		await updateBattery();
		clearInterval(batteryTimer);
		if (batteryCharacteristic) {
			batteryTimer = setInterval(updateBattery, BATTERY_UPDATE_MS);
		}
		setConnected(true, { key: 'connected', values: { value: device.name } });
	} catch (error) {
		setConnected(false, { key: 'connectionFailed', values: { error: errorText(error) } });
	}
};

language.onchange = translate;
translate();

console.assert(Object.values(COMMANDS).flatMap(Object.values).every((value, i) => value === i + 1), 'Command map is invalid');
