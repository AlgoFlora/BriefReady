export const topics:Record<string,string>={
 bakery:'Bakery, bread, baked goods, birthday cakes, desserts and pastries',
 clinic:'Doctor, healthcare, medical clinic, dentist, patient appointments and hospital',
 document:'Documents, reports, invoices, letters, PDF or document editor',
 food:'Restaurant food, cafe, coffee, menu and dining',
 travel:'Hotel travel holidays, flights and tourism',
 fitness:'Gym, yoga studio, health and fitness training',
 education:'School, courses, students, online classes and tutoring',
 store:'Online store, clothing, shopping and ecommerce',
 home:'Real estate, property, apartment rentals and homes',
 beauty:'Beauty salon spa hair and cosmetics',
 tech:'Software technology coding, IT and business tools',
 finance:'Banking investments savings and finance',
 photo:'Photography portfolio art and design',
 auto:'Cars, vehicles and automotive service',
 flowers:'Florist, flowers, garden and plants',
 pets:'Pet services, animals, dogs and cats',
 music:'Music, band, live concerts and songs',
 event:'Wedding party, event management, conference and tickets',
 legal:'Legal services, lawyer and law firm'
}
export function topicFor(text:string,suggested='general'){
 if(/\b(doctor[s]?|clinic|patient[s]?|hospital|dental|dentist|healthcare|medical|dr)\b/i.test(text))return 'clinic'
 if(/\b(documents?|docx|reports?|pdf|invoices?)\b/i.test(text))return 'document'
 if(/\b(doc)\b/i.test(text))return 'clinic'
 if(/\b(bakery|baker|cakes?|bread|pastries|baery)\b/i.test(text))return 'bakery'
 return Object.hasOwn(topics,suggested)?suggested:'general'
}
export const styles=['Warm and friendly','Clean and simple','Elegant and classic','Bright and playful']
