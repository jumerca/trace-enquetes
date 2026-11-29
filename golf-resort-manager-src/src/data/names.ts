// Noms, nationalités et apparences des personnages générés.
export interface Nation { code: string; name: string; flag: string; first: { m: string[]; f: string[] }; last: string[]; weight: number }

export const NATIONS: Nation[] = [
  { code: 'FR', name: 'France', flag: '🇫🇷', weight: 10,
    first: { m: ['Julien', 'Thomas', 'Nicolas', 'Antoine', 'Pierre', 'Hugo', 'Louis', 'Mathieu', 'Olivier', 'Bernard', 'Philippe', 'Alain', 'Romain', 'Clément', 'Paul', 'Jacques', 'Gilles', 'Lucas', 'Arthur', 'Victor'],
      f: ['Camille', 'Julie', 'Sophie', 'Claire', 'Marie', 'Léa', 'Anne', 'Isabelle', 'Chloé', 'Manon', 'Hélène', 'Céline', 'Nathalie', 'Emma', 'Inès', 'Sylvie', 'Valérie', 'Lucie', 'Agathe', 'Margaux'] },
    last: ['Martin', 'Bernard', 'Dubois', 'Laurent', 'Lefèvre', 'Moreau', 'Girard', 'Mercier', 'Fontaine', 'Rousseau', 'Chevalier', 'Garnier', 'Faure', 'Perrin', 'Morel', 'Lambert', 'Bonnet', 'Dupuis', 'Lacroix', 'Marchand', 'Delmas', 'Vidal', 'Castaing', 'Mercadier', 'Roche', 'Besson', 'Brunet', 'Leroy'] },
  { code: 'GB', name: 'Royaume-Uni', flag: '🇬🇧', weight: 2,
    first: { m: ['James', 'Oliver', 'Harry', 'George', 'William', 'Jack', 'Callum', 'Rory'], f: ['Emily', 'Olivia', 'Charlotte', 'Sophie', 'Grace', 'Amelia', 'Isla', 'Fiona'] },
    last: ['Smith', 'Taylor', 'Brown', 'Wilson', 'Campbell', 'Stewart', 'McLeod', 'Fraser', 'Hughes', 'Walker'] },
  { code: 'ES', name: 'Espagne', flag: '🇪🇸', weight: 1.5,
    first: { m: ['Javier', 'Carlos', 'Diego', 'Sergio', 'Pablo', 'Álvaro'], f: ['Lucía', 'Carmen', 'Elena', 'Marta', 'Paula', 'Sara'] },
    last: ['García', 'Fernández', 'López', 'Martínez', 'Sánchez', 'Romero', 'Navarro', 'Ortega'] },
  { code: 'DE', name: 'Allemagne', flag: '🇩🇪', weight: 1.5,
    first: { m: ['Lukas', 'Felix', 'Jonas', 'Max', 'Stefan', 'Tobias'], f: ['Anna', 'Lena', 'Laura', 'Julia', 'Hannah', 'Katrin'] },
    last: ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Becker', 'Hoffmann', 'Wagner'] },
  { code: 'US', name: 'États-Unis', flag: '🇺🇸', weight: 1.5,
    first: { m: ['Michael', 'Ryan', 'Tyler', 'Brandon', 'Kevin', 'Scott'], f: ['Jessica', 'Ashley', 'Megan', 'Lauren', 'Taylor', 'Madison'] },
    last: ['Johnson', 'Williams', 'Davis', 'Miller', 'Anderson', 'Thompson', 'Clark', 'Parker'] },
  { code: 'SE', name: 'Suède', flag: '🇸🇪', weight: 0.8,
    first: { m: ['Erik', 'Lars', 'Anders', 'Oskar'], f: ['Astrid', 'Ingrid', 'Maja', 'Elsa'] },
    last: ['Andersson', 'Johansson', 'Karlsson', 'Nilsson', 'Lindqvist'] },
  { code: 'IT', name: 'Italie', flag: '🇮🇹', weight: 1,
    first: { m: ['Marco', 'Luca', 'Matteo', 'Andrea', 'Davide'], f: ['Giulia', 'Chiara', 'Francesca', 'Sofia', 'Alessia'] },
    last: ['Rossi', 'Russo', 'Ferrari', 'Esposito', 'Bianchi', 'Romano', 'Colombo'] },
  { code: 'JP', name: 'Japon', flag: '🇯🇵', weight: 0.6,
    first: { m: ['Hiroshi', 'Takumi', 'Kenji', 'Ryo'], f: ['Yuki', 'Aiko', 'Hana', 'Mei'] },
    last: ['Sato', 'Suzuki', 'Takahashi', 'Tanaka', 'Watanabe', 'Matsuyama'] },
  { code: 'ZA', name: 'Afrique du Sud', flag: '🇿🇦', weight: 0.5,
    first: { m: ['Pieter', 'Johan', 'Thabo', 'Ernie'], f: ['Lerato', 'Anika', 'Zanele', 'Mia'] },
    last: ['van der Merwe', 'Botha', 'Nkosi', 'Pretorius', 'Dlamini'] },
];

export const SKIN = ['#F3D5B5', '#E8BE98', '#D9A47C', '#C68B5F', '#A66E45', '#7D4F31', '#5A3722'];
export const HAIR = ['#2B1D14', '#4A3121', '#6E4A2E', '#A57A4C', '#D8B878', '#9A9A9A', '#E3E3E3', '#1A1A1A'];
export const SHIRTS = ['#F5F7F2', '#16A36D', '#173D4A', '#35C9C1', '#D4AF65', '#E25B4F', '#4A78C9', '#F2C14E', '#8E5CC2', '#1D1D1D', '#F08AA6', '#83BC53', '#2E5E8E', '#C94F2E'];
export const TROUSERS = ['#1F2A38', '#2B2B2B', '#D8CFB8', '#7C6A50', '#F0EDE4', '#3E5A7A', '#5A5A5A'];
export const CAPS = ['#F5F7F2', '#123D2D', '#1D1D1D', '#E25B4F', '#173D4A', '#D4AF65', '#4A78C9', 'none', 'none'];
