import { cheminInvitation } from './invitation';

describe('Liens d’invitation', () => {
  it('reconnaît un lien vers un salon', () => {
    expect(cheminInvitation('https://senludo.onrender.com/r/AB3CD')).toBe('/r/AB3CD');
    expect(cheminInvitation('https://senludo.onrender.com/r/AB3CD/')).toBe('/r/AB3CD');
  });

  it('ignore les autres adresses', () => {
    expect(cheminInvitation('https://senludo.onrender.com/')).toBeNull();
    expect(cheminInvitation('https://senludo.onrender.com/r/')).toBeNull();
    expect(cheminInvitation('https://senludo.onrender.com/r/AB-CD/x')).toBeNull();
    expect(cheminInvitation('pas une adresse')).toBeNull();
  });
});
