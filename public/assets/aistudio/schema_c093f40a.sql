CREATE DATABASE IF NOT EXISTS Velorent;

USE Velorent;

CREATE TABLE VelorentUser (
    User_ID INT PRIMARY KEY AUTO_INCREMENT,
    First_Name VARCHAR(50) NOT NULL,
    Middle_Name VARCHAR(50) NULL,
    Last_Name VARCHAR(50) NOT NULL,
    Suffix VARCHAR(10) NULL,
    BirthDate DATE NOT NULL,
    Email VARCHAR(100) NOT NULL UNIQUE,
    Pass VARCHAR(255) NOT NULL,
    Contact_Number VARCHAR(15) NOT NULL UNIQUE,
    User_Profile LONGTEXT NULL
);

CREATE TABLE Admin_User (
    Admin_ID INT PRIMARY KEY AUTO_INCREMENT, 
    User_ID INT,
    FOREIGN KEY (User_ID) REFERENCES VelorentUser(User_ID),
    Admin_Status ENUM('Active', 'Banned', 'Suspended') NOT NULL DEFAULT 'Active',
    Admin_Since DATE NOT NULL,
    Admin_Role ENUM('Super Admin', 'User Manager', 'Vehicle Manager', 'Moderator')
);

CREATE TABLE Vehicle_Owner (
    Owner_ID INT PRIMARY KEY AUTO_INCREMENT,
    User_ID INT,
    FOREIGN KEY (User_ID) REFERENCES VelorentUser(User_ID),
    Approved_by INT NULL,
    FOREIGN KEY (Approved_by) REFERENCES Admin_User(Admin_ID),
    Display_Name VARCHAR(50) NOT NULL,
    Verification_Status ENUM('Pending', 'Verified', 'Rejected') DEFAULT 'Pending'
);

CREATE TABLE Customer (
    Customer_ID INT PRIMARY KEY AUTO_INCREMENT,
    User_ID INT,
    FOREIGN KEY (User_ID) REFERENCES VelorentUser(User_ID),
    Approved_by INT NULL,
    FOREIGN KEY (Approved_by) REFERENCES Admin_User(Admin_ID),
    Government_Issued_ID_File LONGTEXT NULL,
    Verification_Status ENUM('Pending', 'Verified', 'Rejected') DEFAULT 'Pending'
);

CREATE TABLE Business_Documents (
    Business_Document_ID INT PRIMARY KEY AUTO_INCREMENT,
    Owner_ID INT,
    FOREIGN KEY (Owner_ID) REFERENCES Vehicle_Owner(Owner_ID),
    Document_Type ENUM('Business Registration', 'Barangay Business Clearance', "Mayor's / Business Permit", 'Certificate of Registration') NOT NULL,
    Document_File LONGTEXT NOT NULL
);

CREATE TABLE Owner_Documents (
    Document_ID INT PRIMARY KEY AUTO_INCREMENT,
    Owner_ID INT,
    FOREIGN KEY (Owner_ID) REFERENCES Vehicle_Owner(Owner_ID),
    Document_Type ENUM('Valid Government Issued ID', 'Birth Certificate', 'Taxpayer Identification Number') NOT NULL,
    Document_Number VARCHAR(30) NOT NULL,
    Document_File LONGTEXT NOT NULL,
    Issue_Date DATE NOT NULL,
    Expiration_Date DATE NULL
);

CREATE TABLE Brand (
    Brand_ID INT PRIMARY KEY AUTO_INCREMENT,
    Brand VARCHAR(50)
);

CREATE TABLE Model (
    Model_ID INT PRIMARY KEY AUTO_INCREMENT,
    Model VARCHAR(50)
);

CREATE TABLE Vehicle (
    Vehicle_ID INT PRIMARY KEY AUTO_INCREMENT,
    Owner_ID INT,
    FOREIGN KEY (Owner_ID) REFERENCES Vehicle_Owner(Owner_ID),
    Plate_Number VARCHAR(15) NOT NULL UNIQUE,
    Vehicle_Registration_Number VARCHAR(30) NOT NULL UNIQUE,
    Vehicle_Type ENUM('Sedan', 'SUV', 'Hatchback', 'Coupe', 'Pickup Truck', 'Van', 'Minivan', 'Sports Car') NOT NULL,
    Brand_ID INT,
    FOREIGN KEY (Brand_ID) REFERENCES Brand(Brand_ID),
    Model_ID INT,
    FOREIGN KEY (Model_ID) REFERENCES Model(Model_ID),
    Model_Year VARCHAR(4) NOT NULL,
    Color VARCHAR(20) NOT NULL,
    Fuel_Type ENUM('Gasoline', 'Diesel', 'Electric', 'Hybrid') NOT NULL,
    Transmission ENUM('Manual', 'Automatic') NOT NULL,
    Seating_Capacity INT NOT NULL,
    Rental_Price INT NOT NULL,
    Vehicle_Description TEXT NOT NULL,
    Default_Pickup_Location TEXT NOT NULL,
    Default_Return_Location TEXT NOT NULL,
    With_Driver_Available BOOLEAN NOT NULL DEFAULT FALSE,
    Driver_Service_Rate INT NOT NULL
);

CREATE TABLE Vehicle_Image (
    Image_ID INT PRIMARY KEY AUTO_INCREMENT,
    Vehicle_ID INT,
    FOREIGN KEY (Vehicle_ID) REFERENCES Vehicle(Vehicle_ID),
    Image LONGTEXT NOT NULL,
    Is_Primary BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE Reservation (
    Reservation_ID INT PRIMARY KEY AUTO_INCREMENT,
    Vehicle_ID INT,
    FOREIGN KEY (Vehicle_ID) REFERENCES Vehicle(Vehicle_ID),
    Customer_ID INT,
    FOREIGN KEY (Customer_ID) REFERENCES Customer(Customer_ID),
    Pickup_Date DATE NOT NULL,
    Return_Date DATE NOT NULL,
    Pickup_Location TEXT,
    Return_Location TEXT,
    Reservation_Status ENUM('Pending', 'Confirmed', 'Cancelled', 'Ongoing', 'Completed', 'Rejected') NOT NULL DEFAULT 'Pending',
    Reservation_Date_Time TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    Driver_Service_Rate INT NOT NULL
);

CREATE TABLE Payment (
    Payment_ID INT PRIMARY KEY AUTO_INCREMENT,
    Reservation_ID INT,
    FOREIGN KEY (Reservation_ID) REFERENCES Reservation(Reservation_ID),
    Payment_Method ENUM('E-wallet', 'Credit/Debit Card') NOT NULL,
    Total_Amount DECIMAL(10,2) NOT NULL,
    Payment_Timestamp TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    Payment_Status ENUM('Paid', 'Awaiting Verification', 'Rejected', 'Refunded'),
    Payment_Proof_File LONGTEXT NULL
);

CREATE TABLE Feedback (
    Feedback_ID INT PRIMARY KEY AUTO_INCREMENT,
    Reservation_ID INT,
    FOREIGN KEY (Reservation_ID) REFERENCES Reservation(Reservation_ID),
    Rating INT NOT NULL,
    Written_Comment TEXT,
    Feedback_Date DATE NOT NULL
);
