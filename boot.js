// Starts the page. If one of its files fails to download, tries again, then says so.
const tries = +(sessionStorage.getItem('tries') || 0)
import('./guest.js').then(() => sessionStorage.removeItem('tries'), () => {
  if (tries < 3) {
    sessionStorage.setItem('tries', tries + 1)
    setTimeout(() => location.reload(), 500)
  } else {
    sessionStorage.removeItem('tries')
    document.getElementById('status').textContent = 'The page did not load. Reload it. / A página não carregou. Recarregue.'
  }
})
