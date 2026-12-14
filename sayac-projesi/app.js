// Sayaç: adım miktarı ve kalıcı değer (localStorage) eklendi
let sayac = localStorage.getItem("sayac") || 0;
const deger = document.getElementById("deger");
const adimKutusu = document.getElementById("adim");
const butonlar = document.querySelectorAll(".btn");

butonlar.forEach(function (btn) {
    btn.addEventListener("click", function (e) {
        const stiller = e.currentTarget.classList;
        const adim = adimKutusu.value;

        if (stiller.contains("azalt")) {
            sayac = sayac - adim;
        } else if (stiller.contains("arttir")) {
            sayac = sayac + adim;
        } else {
            sayac = 0;
        }

        if (sayac > 0) {
            deger.style.color = "green";
        } else if (sayac < 0) {
            deger.style.color = "red";
        } else {
            deger.style.color = "#102a42";
        }

        localStorage.setItem("sayac", sayac);
        deger.innerHTML = sayac + " <small>(adım: " + adim + ")</small>";
    });
});
