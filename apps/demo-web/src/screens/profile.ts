import { els } from '../app/dom';
import { showScreen } from '../app/router';
import {
  DEFAULT_AREA,
  loadProfile,
  saveProfile,
  type PatientProfile,
  type Prescriber,
  type RehabArea,
} from '../profile';
import { goHome } from './home';

export function configureProfile(): void {
  els.btnProfileContinue.addEventListener('click', () => {
    const name = els.profileName.value.trim();
    if (!name) {
      els.profileName.focus();
      return;
    }
    const profile: PatientProfile = {
      name,
      age: els.profileAge.value ? Number(els.profileAge.value) : null,
      area: selectedArea(),
      prescriber: els.profilePrescriber.value as Prescriber,
    };
    saveProfile(profile);
    goHome(profile);
  });

  els.btnProfileBack.addEventListener('click', () => {
    const p = loadProfile();
    if (p) goHome(p);
    else showScreen('language');
  });

  els.btnHomeEditProfile.addEventListener('click', () => showProfile());
}

/** The profile form, pre-filled when editing. First visit: no back link. */
export function showProfile(): void {
  const p = loadProfile();
  if (p) {
    els.profileName.value = p.name;
    els.profileAge.value = p.age ? String(p.age) : '';
    selectArea(p.area);
    els.profilePrescriber.value = p.prescriber;
  }
  els.btnProfileBack.hidden = p === null;
  showScreen('profile');
}

function selectedArea(): RehabArea {
  const checked = els.profileArea.querySelector<HTMLInputElement>('input[name="area"]:checked');
  return (checked?.value as RehabArea | undefined) ?? DEFAULT_AREA;
}

function selectArea(area: RehabArea): void {
  for (const input of els.profileArea.querySelectorAll<HTMLInputElement>('input[name="area"]')) {
    input.checked = input.value === area;
  }
}
