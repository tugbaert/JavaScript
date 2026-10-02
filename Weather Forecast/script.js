const inputSearch=document.getElementById('city-input')
const btnSearch=document.getElementById('search-btn')
const unitToggleBtn=document.getElementById('unit-toggle')

const loadingElement=document.getElementById('loading')
const errorMessage=document.getElementById('error-message')
const weatherContent=document.getElementById('weather-content')

const currentWeatherSection=document.getElementById('current-weather')
const forecastGrid=document.getElementById('forecast-grid')
const bgVideo=document.getElementById('bg-video');

let isCelsius=true;
let lastSearchedCity="";
let currentWeatherData=null;
let locationTitle="";

btnSearch.addEventListener('click',()=>{
    const city=inputSearch.value.trim();
    if(city !==""){
        getWeatherData(city);
    }
});
//Enter tuşunu aktif etme
inputSearch.addEventListener('keypress', (event)=>{
    if(event.key==='Enter'){
        const city=inputSearch.value.trim();
        if(city !== ""){
            getWeatherData(city)
        }
    }
})

unitToggleBtn.addEventListener('click',()=>{
    isCelsius=!isCelsius;
    if(lastSearchedCity && currentWeatherData){
        updateUI();
        unitToggleBtn.textContent=isCelsius ? "°C'den °F'ye geç":"°F'den °C'ye geç";
    }
})
function getVideoSource(code){
    if (code===0 ||code===1) return 'videos/sunny.mp4';
    if (code===2 ||code===3 ||code===45 ||code===48) return 'videos/cloudy.mp4';
    if(code>=51 && code<=65) return 'videos/rainy.mp4';
    if(code>=71 && code<=75) return 'videos/snowy.mp4';
    if(code===95) return 'videos/stormy.mp4';
    return 'videos/varsayilan.mp4';
}

function showError(message){
    loadingElement.classList.add('hidden')
    weatherContent.classList.add('hidden')
    errorMessage.textContent="Hata: "+ message;
    errorMessage.classList.remove('hidden')
}
async function fetchJson(url,errorMsg) {
    try{
        const response=await fetch(url);
        if(!response.ok){
            showError(errorMsg)
            return null;
        }
        return await response.json();   
    }
    catch(error){
        showError("Ağ bağlantısı koptu veya sunucuaya erişilemiyor")
        return null;
    }
}
let weatherCodes={};
async function getCodes() {
    weatherCodes= await fetchJson('./weatherCodes.json',"Hava durumu kodları getirlemedi" ||{})
    console.log(weatherCodes)
}
getCodes();
async function getWeatherData(cityName){
    loadingElement.classList.remove('hidden')
    errorMessage.classList.add('hidden')
    weatherContent.classList.add('hidden')

    lastSearchedCity=cityName;
    const geourl=`https://geocoding-api.open-meteo.com/v1/search?name=${cityName}&count=10&language=tr&format=json`;
    const data= await fetchJson(geourl,"Şehir getirilirken bir sorun yaşandı");       
    if(!data.results || data.results.length ===0){
        showError("Şehir bulunamadı")
        return;
    }
    const resultsGeo=data.results[0];
    const {admin1, country,name, longitude, latitude}=resultsGeo;
    locationTitle=name;
    if (admin1 && admin1!==name) {
        locationTitle +=`, ${admin1}`;
    }
    locationTitle += `, ${country}`;
    const weatherurl=`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&daily=weather_code,temperature_2m_max,temperature_2m_min&current=temperature_2m,weather_code&timezone=auto`;
    const dataWeather= await fetchJson(weatherurl,"Hava durumu getirilirken bir sorun yaşandı")
    if(!dataWeather) return;

    currentWeatherData=dataWeather;
    loadingElement.classList.add('hidden')
    console.log(data)
    console.log(dataWeather)
    console.log(`${cityName} şehri için hava durumu aranıyor...`)
    updateUI();
}   
function formatTemp(temp){
    if(isCelsius){
        return Math.round(temp)
    }else{
        return Math.round((temp * 9/5)+32);
    }
}
function updateUI(){
    //Bugün için
    const {temperature_2m, weather_code}=currentWeatherData.current;
    const videoSrc=getVideoSource(weather_code);
    if (!bgVideo.src.includes(videoSrc)) {
        bgVideo.src=videoSrc;
    }
    const description=weatherCodes[weather_code]||"Bilinmeyen durum";
    currentWeatherSection.innerHTML=`
    <h2>${locationTitle.toUpperCase()}</h2>
    <div class="temp">Sıcaklık: ${formatTemp(temperature_2m)}${isCelsius ? "°C":"°F"}</div>
    <p class="desc">${description}</p>
    `
    weatherContent.classList.remove('hidden');

    //5 günlük kısma geçiyoruz
    const {temperature_2m_max, temperature_2m_min, time, weather_code: daily_weather_code}= currentWeatherData.daily;
    const gunlukVeriler=time.map((tarih, index)=>{
        return{
            tarih:tarih,
            kod:daily_weather_code[index],
            maxTemp:temperature_2m_max[index],
            minTemp:temperature_2m_min[index]
        };
    });
    
    const besGunlukVeri=gunlukVeriler.filter((gun, index)=> index<5);
    const kartlarHtml=besGunlukVeri.map(gun=>{
        const tarih= new Date(gun.tarih)
        const uygunTarih= tarih.toLocaleDateString('tr-TR', {
            weekday:'long',
            day:'numeric',
            month:'long'
        });
        const havaMetni=weatherCodes[gun.kod]||"Bilinmiyor";
        return `
        <div class="forecast-card">
            <h3>${uygunTarih}</h3>
            <div style="font-size: 2rem; margin:10px 0;">
               <!-- ${havaMetni.split(' ')[1]} buraya emoji koymak istiyorum-->
            </div>
            <p><strong>Max:</strong>${formatTemp(gun.maxTemp)} ${isCelsius ? "°C":"°F"}</p>
            <p><strong>Min:</strong>${formatTemp(gun.minTemp)} ${isCelsius ? "°C":"°F"}</p>
            <p style="font-size: 0.9rem; color:var(--text-muted)">${havaMetni}</p>
        </div>
        `;
    }).join('')

    forecastGrid.innerHTML=kartlarHtml;
}

