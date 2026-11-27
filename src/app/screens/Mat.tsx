import { Icon } from '../../design/icons';
import { ActionBar, ScreenHeader } from '../../design/ui';
import { back } from '../router';

/** The printable mat: the only physical thing the app asks for. */
export function MatScreen() {
  return (
    <>
      <ScreenHeader title="Votre tapis" back={{ label: 'Retour', onClick: () => back('/') }} subtitle="Le repère de votre atelier, à poser sur la table." />
      <section className="b-mat"><img src="/tapis/tapis-a3.svg" alt="Aperçu du tapis EduMinds : une feuille avec un repère noir à chaque coin" draggable={false} /></section>
      <ol className="b-steps">
        <li><b>1</b><span><strong>Imprimez</strong> le tapis en A3, à 100 % (taille réelle).</span></li>
        <li><b>2</b><span><strong>Posez-le</strong> à plat, bien éclairé : les quatre carrés noirs doivent rester visibles.</span></li>
        <li><b>3</b><span><strong>Pas de grande imprimante ?</strong> Imprimez les quatre coins en A4 et posez-les aux coins de n’importe quelle table : l’atelier prend la taille de votre surface.</span></li>
      </ol>
      <ActionBar>
        <a className="btn btn--primary btn--lg" href="/tapis/tapis-a3.pdf" download="Tapis-EduMinds-A3.pdf"><Icon name="download" size={20} />Tapis A3</a>
        <a className="btn btn--secondary btn--lg" href="/tapis/coins-tapis.pdf" download="Coins-EduMinds-A4.pdf">Quatre coins A4</a>
      </ActionBar>
    </>
  );
}
